
import format from "pg-format";
import databasePool from "../config/database.js";

// --------------------------------------------------
// RESPONSE HELPERS
// --------------------------------------------------

const successResponse = (res, statusCode, message, data = null) => {
    return res.status(statusCode).json({
        success: true,
        statusCode,
        message,
        data
    });
};

const errorResponse = (res, statusCode, message) => {
    return res.status(statusCode).json({
        success: false,
        statusCode,
        message
    });
};

// --------------------------------------------------
// REPORT TYPES
// --------------------------------------------------

const VALID_REPORTS = [
    "current-hostellers",
    "vacated-hostellers",
    "fee-payments",
    "monthly-collection",
    "pending-dues",
    "room-wise",
    "vacant-beds",
    "building-wise",
    "expenses",
    "mess"
];

const REPORT_TITLES = {
    "current-hostellers": "Current Hostellers",
    "vacated-hostellers": "Vacated Hostellers",
    "fee-payments": "Fee Payments",
    "monthly-collection": "Monthly Collection",
    "pending-dues": "Pending Dues",
    "room-wise": "Room-wise Report",
    "vacant-beds": "Vacant Beds",
    "building-wise": "Building-wise Report",
    "expenses": "Expenses Report",
    "mess": "Weekly Mess Menu"
};

// --------------------------------------------------
// COMMON FILTER BUILDER
// --------------------------------------------------

function buildFilters(query, options = {}) {
    const {
        searchColumns = [],
        buildingColumn = null,
        dateColumn = null
    } = options;

    const conditions = [];
    const values = [];

    function addCondition(condition, value) {
        values.push(value);

        conditions.push(
            condition.replace("?", `$${values.length}`)
        );
    }

    if (query.building_id && buildingColumn) {
        const buildingId = Number(query.building_id);

        if (!Number.isInteger(buildingId) || buildingId <= 0) {
            throw new Error("Invalid building_id");
        }

        addCondition(`${buildingColumn} = ?`, buildingId);
    }

    if (query.search && String(query.search).trim()) {
        const searchValue = `%${String(query.search).trim()}%`;

        const searchConditions = searchColumns.map(column => {
            values.push(searchValue);

            return `COALESCE((${column})::TEXT, '') ILIKE $${values.length}`;
        });

        if (searchConditions.length) {
            conditions.push(`(${searchConditions.join(" OR ")})`);
        }
    }

    if (dateColumn) {
        if (
            query.searchBy === "month" &&
            /^\d{4}-\d{2}$/.test(query.month || "")
        ) {
            addCondition(
                `DATE_TRUNC('month', ${dateColumn}) = DATE_TRUNC('month', ?::DATE)`,
                `${query.month}-01`
            );
        }

        if (
            query.searchBy === "year" &&
            /^\d{4}$/.test(query.year || "")
        ) {
            addCondition(
                `EXTRACT(YEAR FROM ${dateColumn}) = ?`,
                Number(query.year)
            );
        }

        if (query.searchBy === "date-range") {
            if (query.startDate) {
                addCondition(
                    `${dateColumn}::DATE >= ?::DATE`,
                    query.startDate
                );
            }

            if (query.endDate) {
                addCondition(
                    `${dateColumn}::DATE <= ?::DATE`,
                    query.endDate
                );
            }
        }
    }

    return {
        where: conditions.length
            ? ` AND ${conditions.join(" AND ")}`
            : "",
        values
    };
}

// --------------------------------------------------
// CSV HELPERS
// --------------------------------------------------

function csvEscape(value) {
    if (value === null || value === undefined) {
        return '""';
    }

    if (typeof value === "object") {
        value = JSON.stringify(value);
    }

    return `"${String(value).replace(/"/g, '""')}"`;
}

function createCsv(records) {
    if (!records.length) {
        return "";
    }

    const columns = Object.keys(records[0]);

    const header = columns
        .map(column => csvEscape(column))
        .join(",");

    const rows = records.map(record =>
        columns
            .map(column => csvEscape(record[column]))
            .join(",")
    );

    return [header, ...rows].join("\n");
}

// --------------------------------------------------
// REPORT TOTALS
// --------------------------------------------------

function calculateTotals(type, records) {
    const totals = {
        total_records: records.length
    };

    if (type === "fee-payments") {
        totals.total_amount = records.reduce(
            (sum, row) => sum + Number(row.amount || 0),
            0
        );
    }

    if (type === "monthly-collection") {
        totals.total_payments = records.reduce(
            (sum, row) => sum + Number(row.payments || 0),
            0
        );

        totals.total_collected = records.reduce(
            (sum, row) => sum + Number(row.collected || 0),
            0
        );
    }

    if (type === "pending-dues") {
        totals.total_paid = records.reduce(
            (sum, row) => sum + Number(row.paid || 0),
            0
        );

        totals.total_balance = records.reduce(
            (sum, row) => sum + Number(row.balance || 0),
            0
        );
    }

    if (type === "vacant-beds") {
        totals.total_free_beds = records.reduce(
            (sum, row) => sum + Number(row.free_beds || 0),
            0
        );
    }

    if (type === "building-wise") {
        totals.total_rooms = records.reduce(
            (sum, row) => sum + Number(row.rooms || 0),
            0
        );

        totals.total_beds = records.reduce(
            (sum, row) => sum + Number(row.total_beds || 0),
            0
        );

        totals.total_hostellers = records.reduce(
            (sum, row) => sum + Number(row.hostellers || 0),
            0
        );

        totals.total_vacant_beds = records.reduce(
            (sum, row) => sum + Number(row.vacant_beds || 0),
            0
        );
    }

    if (type === "expenses") {
        totals.total_expense_amount = records.reduce(
            (sum, row) => sum + Number(row.amount || 0),
            0
        );
    }

    return totals;
}

// --------------------------------------------------
// FILTER OPTIONS
// --------------------------------------------------

async function getFilterOptions(tables) {
    const [
        buildings,
        feeTypes,
        paymentModes,
        years,
        expenseCategories,
        expensePaymentModes,
        messSlots
    ] = await Promise.all([
        databasePool.query(`
            SELECT building_id, building_name
            FROM ${tables.buildings}
            ORDER BY building_name
        `),

        databasePool.query(`
            SELECT DISTINCT fee_type
            FROM ${tables.fees}
            WHERE fee_type IS NOT NULL
            ORDER BY fee_type
        `),

        databasePool.query(`
            SELECT DISTINCT payment_mode
            FROM ${tables.feePayments}
            WHERE payment_mode IS NOT NULL
            ORDER BY payment_mode
        `),

        databasePool.query(`
            SELECT DISTINCT EXTRACT(YEAR FROM payment_date)::INTEGER AS year
            FROM ${tables.feePayments}
            ORDER BY year DESC
        `),

        databasePool.query(`
            SELECT DISTINCT category
            FROM ${tables.expenses}
            WHERE category IS NOT NULL
            ORDER BY category
        `),

        databasePool.query(`
            SELECT DISTINCT payment_mode
            FROM ${tables.expenses}
            WHERE payment_mode IS NOT NULL
            ORDER BY payment_mode
        `),

        databasePool.query(`
            SELECT
                slot_id,
                slot_name,
                start_time,
                end_time
            FROM ${tables.messSlots}
            WHERE status = 'ACTIVE'
            ORDER BY start_time
        `)
    ]);

    return {
        buildings: buildings.rows,
        feeTypes: feeTypes.rows.map(row => row.fee_type),
        paymentModes: paymentModes.rows.map(row => row.payment_mode),
        years: years.rows.map(row => row.year),

        expenseCategories: expenseCategories.rows.map(
            row => row.category
        ),

        expensePaymentModes: expensePaymentModes.rows.map(
            row => row.payment_mode
        ),

        messTimeSlots: messSlots.rows
    };
}

// --------------------------------------------------
// MAIN REPORT CONTROLLER
// --------------------------------------------------

export const getReportController = async (req, res) => {
    try {
        const query = req.query || {};
        const schemaName = req.tenant.schema_name;

        const type = query.type || "current-hostellers";

        if (!VALID_REPORTS.includes(type)) {
            return errorResponse(
                res,
                400,
                `Invalid report type. Supported types: ${VALID_REPORTS.join(", ")}`
            );
        }

        const page = Math.max(
            parseInt(query.page, 10) || 1,
            1
        );

        const limit = Math.min(
            Math.max(parseInt(query.limit, 10) || 10, 1),
            100
        );

        // Tenant-specific tables
        const tables = {
            buildings: format("%I.%I", schemaName, "buildings"),
            rooms: format("%I.%I", schemaName, "rooms"),
            hostellers: format("%I.%I", schemaName, "hostellers"),
            allocations: format("%I.%I", schemaName, "room_allocations"),

            fees: format("%I.%I", schemaName, "fees"),
            feePayments: format("%I.%I", schemaName, "fee_payments"),

            expenses: format("%I.%I", schemaName, "expenses"),
            messSlots: format("%I.%I", schemaName, "mess_time_slots"),
            messMenus: format("%I.%I", schemaName, "mess_weekly_menu")
        };

        let sql = "";
        let values = [];

        // --------------------------------------------------
        // 1. CURRENT HOSTELLERS
        // --------------------------------------------------

        if (type === "current-hostellers") {
            const filter = buildFilters(query, {
                dateColumn: "h.joining_date",
                buildingColumn: "r.building_id",
                searchColumns: [
                    "h.full_name",
                    "h.phone",
                    "b.building_name",
                    "r.room_number",
                    "r.floor_number"
                ]
            });

            sql = `
                SELECT
                    h.hosteller_id,
                    h.full_name AS name,
                    h.phone,
                    b.building_name AS building,
                    r.floor_number AS floor,
                    r.room_number AS room,
                    TO_CHAR(h.joining_date, 'YYYY-MM-DD') AS joining_date,
                    h.status

                FROM ${tables.hostellers} h

                JOIN ${tables.allocations} a
                    ON a.hosteller_id = h.hosteller_id
                    AND a.status = 'ACTIVE'

                JOIN ${tables.rooms} r
                    ON r.room_id = a.room_id

                JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                WHERE h.status = 'ACTIVE'
                ${filter.where}

                ORDER BY h.hosteller_id DESC
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 2. VACATED HOSTELLERS
        // --------------------------------------------------

        else if (type === "vacated-hostellers") {
            const filter = buildFilters(query, {
                dateColumn: "a.vacating_date",
                buildingColumn: "r.building_id",
                searchColumns: [
                    "h.full_name",
                    "h.phone",
                    "b.building_name",
                    "r.room_number",
                    "a.vacating_reason"
                ]
            });

            sql = `
                SELECT
                    h.hosteller_id,
                    h.full_name AS name,
                    h.phone,
                    b.building_name AS building,
                    r.floor_number AS floor,
                    r.room_number AS room,

                    TO_CHAR(
                        h.joining_date,
                        'YYYY-MM-DD'
                    ) AS joining_date,

                    TO_CHAR(
                        a.vacating_date,
                        'YYYY-MM-DD'
                    ) AS vacating_date,

                    a.vacating_reason AS reason,
                    a.status

                FROM ${tables.hostellers} h

                JOIN LATERAL (
                    SELECT
                        allocation_id,
                        room_id,
                        vacating_date,
                        vacating_reason,
                        status
                    FROM ${tables.allocations}
                    WHERE hosteller_id = h.hosteller_id
                    ORDER BY allocation_id DESC
                    LIMIT 1
                ) a ON TRUE

                LEFT JOIN ${tables.rooms} r
                    ON r.room_id = a.room_id

                LEFT JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                WHERE a.status = 'VACATED'
                ${filter.where}

                ORDER BY a.vacating_date DESC NULLS LAST
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 3. FEE PAYMENTS
        // --------------------------------------------------

        else if (type === "fee-payments") {
            const filter = buildFilters(query, {
                dateColumn: "p.payment_date",
                buildingColumn: "r.building_id",
                searchColumns: [
                    "h.full_name",
                    "h.phone",
                    "b.building_name",
                    "f.fee_type",
                    "p.payment_mode",
                    "p.reference_note"
                ]
            });

            values = [...filter.values];

            let extraConditions = "";

            if (query.feeType) {
                values.push(query.feeType);
                extraConditions += ` AND f.fee_type = $${values.length}`;
            }

            if (query.paymentMode) {
                values.push(query.paymentMode);
                extraConditions += ` AND p.payment_mode = $${values.length}`;
            }

            sql = `
                SELECT
                    p.payment_id,
                    p.fee_id,

                    TO_CHAR(
                        p.payment_date,
                        'YYYY-MM-DD'
                    ) AS payment_date,

                    h.full_name AS hosteller,
                    h.phone,
                    b.building_name AS building,

                    f.fee_type,
                    f.billing_month,

                    p.amount,
                    p.payment_mode,
                    COALESCE(p.reference_note, '-') AS reference_note

                FROM ${tables.feePayments} p

                JOIN ${tables.fees} f
                    ON f.fee_id = p.fee_id

                JOIN ${tables.allocations} a
                    ON a.allocation_id = f.allocation_id

                JOIN ${tables.hostellers} h
                    ON h.hosteller_id = a.hosteller_id

                LEFT JOIN ${tables.rooms} r
                    ON r.room_id = a.room_id

                LEFT JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                WHERE 1 = 1
                ${filter.where}
                ${extraConditions}

                ORDER BY p.payment_date DESC, p.payment_id DESC
            `;
        }

        // --------------------------------------------------
        // 4. MONTHLY COLLECTION
        // --------------------------------------------------

        else if (type === "monthly-collection") {
            const filter = buildFilters(query, {
                dateColumn: "p.payment_date",
                searchColumns: [
                    "h.full_name",
                    "h.phone",
                    "p.payment_mode"
                ]
            });

            sql = `
                SELECT
                    TO_CHAR(
                        DATE_TRUNC('month', p.payment_date),
                        'Mon YYYY'
                    ) AS fee_month,

                    COUNT(p.payment_id)::INTEGER AS payments,

                    COALESCE(
                        SUM(p.amount),
                        0
                    ) AS collected

                FROM ${tables.feePayments} p

                JOIN ${tables.fees} f
                    ON f.fee_id = p.fee_id

                JOIN ${tables.allocations} a
                    ON a.allocation_id = f.allocation_id

                JOIN ${tables.hostellers} h
                    ON h.hosteller_id = a.hosteller_id

                WHERE 1 = 1
                ${filter.where}

                GROUP BY DATE_TRUNC('month', p.payment_date)

                ORDER BY DATE_TRUNC('month', p.payment_date) DESC
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 5. PENDING DUES
        // --------------------------------------------------

        else if (type === "pending-dues") {
            const filter = buildFilters(query, {
                dateColumn: "f.from_date",
                buildingColumn: "r.building_id",
                searchColumns: [
                    "h.full_name",
                    "h.phone",
                    "b.building_name",
                    "r.room_number",
                    "f.fee_type"
                ]
            });

            sql = `
                SELECT
                    h.hosteller_id,
                    h.full_name AS hosteller,
                    h.phone,

                    b.building_name AS building,
                    r.floor_number AS floor,
                    r.room_number AS room,

                    f.fee_type,
                    f.billing_month,
                    f.total_amount,

                    COALESCE(
                        SUM(p.amount),
                        0
                    ) AS paid,

                    GREATEST(
                        f.total_amount - COALESCE(SUM(p.amount), 0),
                        0
                    ) AS balance

                FROM ${tables.fees} f

                JOIN ${tables.allocations} a
                    ON a.allocation_id = f.allocation_id

                JOIN ${tables.hostellers} h
                    ON h.hosteller_id = a.hosteller_id

                LEFT JOIN ${tables.rooms} r
                    ON r.room_id = a.room_id

                LEFT JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                LEFT JOIN ${tables.feePayments} p
                    ON p.fee_id = f.fee_id

                WHERE h.status = 'ACTIVE'
                ${filter.where}

                GROUP BY
                    h.hosteller_id,
                    h.full_name,
                    h.phone,
                    b.building_name,
                    r.floor_number,
                    r.room_number,
                    f.fee_id,
                    f.fee_type,
                    f.billing_month,
                    f.total_amount,
                    f.from_date

                HAVING f.total_amount > COALESCE(SUM(p.amount), 0)

                ORDER BY f.from_date DESC, h.full_name
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 6. ROOM-WISE
        // --------------------------------------------------

        else if (type === "room-wise") {
            const filter = buildFilters(query, {
                buildingColumn: "r.building_id",
                searchColumns: [
                    "b.building_name",
                    "r.floor_number",
                    "r.room_number",
                    "h.full_name"
                ]
            });

            sql = `
                SELECT
                    b.building_name AS building,
                    r.floor_number AS floor,
                    r.room_number AS room,

                    r.capacity,
                    r.available_capacity,
                    r.cost,

                    COALESCE(
                        STRING_AGG(
                            h.full_name,
                            ', ' ORDER BY h.full_name
                        ),
                        '-'
                    ) AS staying_hostellers

                FROM ${tables.rooms} r

                JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                LEFT JOIN ${tables.allocations} a
                    ON a.room_id = r.room_id
                    AND a.status = 'ACTIVE'

                LEFT JOIN ${tables.hostellers} h
                    ON h.hosteller_id = a.hosteller_id
                    AND h.status = 'ACTIVE'

                WHERE 1 = 1
                ${filter.where}

                GROUP BY
                    r.room_id,
                    b.building_name,
                    r.floor_number,
                    r.room_number,
                    r.capacity,
                    r.available_capacity,
                    r.cost

                ORDER BY
                    b.building_name,
                    r.floor_number,
                    r.room_number
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 7. VACANT BEDS
        // --------------------------------------------------

        else if (type === "vacant-beds") {
            const filter = buildFilters(query, {
                buildingColumn: "r.building_id",
                searchColumns: [
                    "b.building_name",
                    "r.floor_number",
                    "r.room_number"
                ]
            });

            sql = `
                SELECT
                    b.building_name AS building,
                    r.floor_number AS floor,
                    r.room_number AS room,

                    r.capacity,

                    COUNT(a.allocation_id)::INTEGER AS occupied_beds,

                    GREATEST(
                        r.capacity - COUNT(a.allocation_id)::INTEGER,
                        0
                    ) AS free_beds,

                    r.cost

                FROM ${tables.rooms} r

                JOIN ${tables.buildings} b
                    ON b.building_id = r.building_id

                LEFT JOIN ${tables.allocations} a
                    ON a.room_id = r.room_id
                    AND a.status = 'ACTIVE'

                WHERE 1 = 1
                ${filter.where}

                GROUP BY
                    r.room_id,
                    b.building_name,
                    r.floor_number,
                    r.room_number,
                    r.capacity,
                    r.cost

                HAVING
                    r.capacity - COUNT(a.allocation_id)::INTEGER > 0

                ORDER BY
                    b.building_name,
                    r.floor_number,
                    r.room_number
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 8. BUILDING-WISE
        // --------------------------------------------------

        else if (type === "building-wise") {
            const filter = buildFilters(query, {
                searchColumns: ["b.building_name"]
            });

            sql = `
                WITH room_summary AS (
                    SELECT
                        r.room_id,
                        r.building_id,
                        r.capacity,

                        COUNT(a.allocation_id)::INTEGER AS occupied_beds,

                        GREATEST(
                            r.capacity - COUNT(a.allocation_id)::INTEGER,
                            0
                        ) AS vacant_beds

                    FROM ${tables.rooms} r

                    LEFT JOIN ${tables.allocations} a
                        ON a.room_id = r.room_id
                        AND a.status = 'ACTIVE'

                    GROUP BY
                        r.room_id,
                        r.building_id,
                        r.capacity
                )

                SELECT
                    b.building_id,
                    b.building_name AS building,

                    COUNT(rs.room_id)::INTEGER AS rooms,

                    COALESCE(
                        SUM(rs.capacity),
                        0
                    )::INTEGER AS total_beds,

                    COALESCE(
                        SUM(rs.occupied_beds),
                        0
                    )::INTEGER AS hostellers,

                    COALESCE(
                        SUM(rs.vacant_beds),
                        0
                    )::INTEGER AS vacant_beds,

                    CASE
                        WHEN COALESCE(SUM(rs.capacity), 0) = 0
                            THEN '0%'
                        ELSE
                            ROUND(
                                SUM(rs.occupied_beds)::NUMERIC
                                / SUM(rs.capacity) * 100
                            )::TEXT || '%'
                    END AS occupancy

                FROM ${tables.buildings} b

                LEFT JOIN room_summary rs
                    ON rs.building_id = b.building_id

                WHERE 1 = 1
                ${filter.where}

                GROUP BY
                    b.building_id,
                    b.building_name

                ORDER BY b.building_name
            `;

            values = filter.values;
        }

        // --------------------------------------------------
        // 9. EXPENSES
        // --------------------------------------------------

        else if (type === "expenses") {
            const filter = buildFilters(query, {
                dateColumn: "e.expense_date",
                searchColumns: [
                    "e.expense_title",
                    "e.category",
                    "e.vendor_name",
                    "e.payment_mode",
                    "e.description"
                ]
            });

            values = [...filter.values];

            let extraConditions = "";

            if (query.category) {
                values.push(query.category);
                extraConditions += ` AND e.category = $${values.length}`;
            }

            if (query.paymentMode) {
                values.push(query.paymentMode);
                extraConditions += ` AND e.payment_mode = $${values.length}`;
            }

            sql = `
                SELECT
                    e.expense_id,
                    e.expense_title,
                    e.category,
                    e.amount,

                    TO_CHAR(
                        e.expense_date,
                        'YYYY-MM-DD'
                    ) AS expense_date,

                    e.payment_mode,
                    e.vendor_name,
                    e.description,
                    e.receipt_url,

                    TO_CHAR(
                        e.created_at,
                        'YYYY-MM-DD HH24:MI:SS'
                    ) AS created_at

                FROM ${tables.expenses} e

                WHERE 1 = 1
                ${filter.where}
                ${extraConditions}

                ORDER BY
                    e.expense_date DESC,
                    e.expense_id DESC
            `;
        }

        // --------------------------------------------------
        // 10. MESS WEEKLY MENU
        // --------------------------------------------------

        else if (type === "mess") {
            const filter = buildFilters(query, {
                searchColumns: [
                    "s.slot_name",
                    "m.food_items",
                    "m.description",
                    `CASE m.day_of_week
                        WHEN 0 THEN 'Sunday'
                        WHEN 1 THEN 'Monday'
                        WHEN 2 THEN 'Tuesday'
                        WHEN 3 THEN 'Wednesday'
                        WHEN 4 THEN 'Thursday'
                        WHEN 5 THEN 'Friday'
                        WHEN 6 THEN 'Saturday'
                    END`
                ]
            });

            values = [...filter.values];

            let extraConditions = "";

            if (query.slot_id) {
                const slotId = Number(query.slot_id);

                if (!Number.isInteger(slotId) || slotId <= 0) {
                    return errorResponse(
                        res,
                        400,
                        "Invalid slot_id"
                    );
                }

                values.push(slotId);
                extraConditions += ` AND m.slot_id = $${values.length}`;
            }

            if (query.day_of_week !== undefined) {
                const day = Number(query.day_of_week);

                if (!Number.isInteger(day) || day < 0 || day > 6) {
                    return errorResponse(
                        res,
                        400,
                        "day_of_week must be between 0 and 6"
                    );
                }

                values.push(day);
                extraConditions += ` AND m.day_of_week = $${values.length}`;
            }

            sql = `
                SELECT
                    m.weekly_menu_id,
                    m.slot_id,
                    s.slot_name,

                    TO_CHAR(
                        s.start_time,
                        'HH12:MI AM'
                    ) AS start_time,

                    TO_CHAR(
                        s.end_time,
                        'HH12:MI AM'
                    ) AS end_time,

                    m.day_of_week,

                    CASE m.day_of_week
                        WHEN 0 THEN 'Sunday'
                        WHEN 1 THEN 'Monday'
                        WHEN 2 THEN 'Tuesday'
                        WHEN 3 THEN 'Wednesday'
                        WHEN 4 THEN 'Thursday'
                        WHEN 5 THEN 'Friday'
                        WHEN 6 THEN 'Saturday'
                    END AS day_name,

                    m.food_items,
                    m.description

                FROM ${tables.messMenus} m

                JOIN ${tables.messSlots} s
                    ON s.slot_id = m.slot_id

                WHERE s.status = 'ACTIVE'
                ${filter.where}
                ${extraConditions}

                ORDER BY
                    m.day_of_week,
                    s.start_time,
                    s.slot_name
            `;
        }

        // --------------------------------------------------
        // EXECUTE REPORT
        // --------------------------------------------------

        const result = await databasePool.query(sql, values);

        const allRecords = result.rows;

        const totals = calculateTotals(type, allRecords);

        // --------------------------------------------------
        // CSV EXPORT
        // --------------------------------------------------

        if (String(query.export).toLowerCase() === "csv") {
            const csv = createCsv(allRecords);

            res.setHeader(
                "Content-Type",
                "text/csv; charset=utf-8"
            );

            res.setHeader(
                "Content-Disposition",
                `attachment; filename="${type}.csv"`
            );

            return res.status(200).send(csv);
        }

        // --------------------------------------------------
        // PAGINATION
        // --------------------------------------------------

        const totalRecords = allRecords.length;
        const totalPages = Math.ceil(totalRecords / limit);
        const offset = (page - 1) * limit;

        const records = allRecords.slice(
            offset,
            offset + limit
        );

        // --------------------------------------------------
        // FILTER OPTIONS
        // --------------------------------------------------

        const filterOptions = await getFilterOptions(tables);

        return successResponse(
            res,
            200,
            `${REPORT_TITLES[type]} fetched successfully`,
            {
                type,
                title: REPORT_TITLES[type],
                records,
                totals,

                filters: {
                    applied: {
                        search: query.search || null,
                        searchBy: query.searchBy || null,
                        month: query.month || null,
                        year: query.year || null,
                        startDate: query.startDate || null,
                        endDate: query.endDate || null,
                        building_id: query.building_id || null,
                        feeType: query.feeType || null,
                        paymentMode: query.paymentMode || null,
                        category: query.category || null,
                        slot_id: query.slot_id || null,
                        day_of_week: query.day_of_week ?? null
                    },

                    options: filterOptions
                },

                pagination: {
                    page,
                    limit,
                    totalRecords,
                    totalPages,
                    hasNextPage: page < totalPages,
                    hasPreviousPage: page > 1
                }
            }
        );

    } catch (error) {
        console.error("Get reports error:", error);

        return errorResponse(
            res,
            500,
            "Failed to fetch reports"
        );
    }
};
