import format from "pg-format";
import databasePool from "../config/database.js";

// POST /fees/collect
export const collectFee = async (req, res) => {
    let client;

    const {
        hosteller_id,
        fee_type,
        rate,
        billing_month,
        from_date,
        to_date,
        amount,
        payment_date,
        payment_mode,
        reference_note
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    // Normalize fee type
    const feeType = String(fee_type || "")
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");

    const normalizedFeeType =
        feeType === "DAY_WISE" ? "DAILY" : feeType;

    // Normalize payment mode
    const paymentMode = String(payment_mode || "")
        .trim()
        .toUpperCase()
        .replace(/[\s-]+/g, "_");

    const validPaymentModes = [
        "CASH",
        "UPI",
        "BANK_TRANSFER",
        "CARD",
        "CHEQUE"
    ];

    // Validate hosteller ID
    if (!/^[1-9]\d*$/.test(String(hosteller_id || ""))) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid hosteller ID"
        });
    }

    // Validate fee type
    if (!["MONTHLY", "DAILY"].includes(normalizedFeeType)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Fee type must be MONTHLY or DAILY"
        });
    }

    // Validate payment amount
    if (
        amount === undefined ||
        amount === null ||
        amount === "" ||
        !Number.isFinite(Number(amount)) ||
        Number(amount) <= 0
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Payment amount must be greater than zero"
        });
    }

    // Validate payment mode
    if (!validPaymentModes.includes(paymentMode)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid payment mode"
        });
    }

    // Validate date format
    const isValidDate = (date) => {
        if (
            typeof date !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date)
        ) {
            return false;
        }

        const parsedDate = new Date(`${date}T00:00:00.000Z`);

        return (
            !Number.isNaN(parsedDate.getTime()) &&
            parsedDate.toISOString().slice(0, 10) === date
        );
    };

    let billingMonthDate = null;
    let periodStart = null;
    let periodEnd = null;
    let numberOfDays = null;
    let dailyRate = null;

    // Validate monthly fee
    if (normalizedFeeType === "MONTHLY") {
        if (
            typeof billing_month !== "string" ||
            !/^\d{4}-(0[1-9]|1[0-2])$/.test(billing_month)
        ) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Billing month is required in YYYY-MM format"
            });
        }

        billingMonthDate = `${billing_month}-01`;

        const [year, month] = billing_month.split("-").map(Number);

        periodStart = billingMonthDate;
        periodEnd = new Date(
            Date.UTC(year, month, 0)
        ).toISOString().slice(0, 10);
    }

    // Validate daily fee
    if (normalizedFeeType === "DAILY") {
        if (!isValidDate(from_date) || !isValidDate(to_date)) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Valid from_date and to_date are required"
            });
        }

        if (to_date < from_date) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "To date cannot be earlier than from date"
            });
        }

        if (
            rate === undefined ||
            rate === null ||
            rate === "" ||
            !Number.isFinite(Number(rate)) ||
            Number(rate) <= 0
        ) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Daily rate must be greater than zero"
            });
        }

        periodStart = from_date;
        periodEnd = to_date;

        numberOfDays =
            Math.round(
                (Date.parse(`${to_date}T00:00:00Z`) -
                 Date.parse(`${from_date}T00:00:00Z`)) /
                86400000
            ) + 1;

        dailyRate = Math.round(Number(rate) * 100) / 100;
    }

    // Validate optional payment date
    if (
        payment_date !== undefined &&
        !isValidDate(payment_date)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid payment date. Use YYYY-MM-DD format"
        });
    }

    try {
        client = await databasePool.connect();

        await client.query("BEGIN");

        // Find allocation covering the billing period and lock it
        const allocationResult = await client.query(
            format(
                `SELECT
                    ra.allocation_id,
                    ra.allocation_date,
                    ra.vacating_date,
                    ra.status AS allocation_status,
                    r.cost AS monthly_cost
                 FROM %I.room_allocations ra
                 INNER JOIN %I.rooms r
                    ON r.room_id = ra.room_id
                 WHERE ra.hosteller_id = $1::INTEGER
                   AND ra.allocation_date <= $2::DATE
                   AND (
                       ra.vacating_date IS NULL
                       OR ra.vacating_date >= $3::DATE
                   )
                 ORDER BY ra.allocation_date DESC
                 LIMIT 1
                 FOR UPDATE OF ra`,
                schemaName,
                schemaName
            ),
            [
                Number(hosteller_id),
                periodEnd,
                periodStart
            ]
        );

        if (allocationResult.rowCount === 0) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "No room allocation found for this hosteller and billing period"
            });
        }

        const allocation = allocationResult.rows[0];

        // Get fee rate and calculate total amount
        let feeRate;
        let totalAmount;
        let feePeriod;

        if (normalizedFeeType === "MONTHLY") {
            feeRate = Number(allocation.monthly_cost);

            if (!Number.isFinite(feeRate) || feeRate <= 0) {
                await client.query("ROLLBACK");

                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Monthly room cost is not configured correctly"
                });
            }

            totalAmount = Math.round(feeRate * 100) / 100;
            feePeriod = billingMonthDate;

        } else {
            feeRate = dailyRate;

            totalAmount = Math.round(
                numberOfDays * feeRate * 100
            ) / 100;

            feePeriod = null;
        }

        // Find existing fee record for this billing period
        let feeResult;

        if (normalizedFeeType === "MONTHLY") {
            feeResult = await client.query(
                format(
                    `SELECT *
                     FROM %I.fees
                     WHERE allocation_id = $1::INTEGER
                       AND fee_type = 'MONTHLY'
                       AND billing_month = $2::DATE
                     FOR UPDATE`,
                    schemaName
                ),
                [
                    allocation.allocation_id,
                    feePeriod
                ]
            );

        } else {
            feeResult = await client.query(
                format(
                    `SELECT *
                     FROM %I.fees
                     WHERE allocation_id = $1::INTEGER
                       AND fee_type = 'DAILY'
                       AND from_date = $2::DATE
                       AND to_date = $3::DATE
                     FOR UPDATE`,
                    schemaName
                ),
                [
                    allocation.allocation_id,
                    from_date,
                    to_date
                ]
            );
        }

        let fee;

        if (feeResult.rowCount > 0) {
            fee = feeResult.rows[0];

            // Do not change the rate or total of an existing fee
            if (
                normalizedFeeType === "DAILY" &&
                Number(fee.rate) !== feeRate
            ) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    success: false,
                    statusCode: 409,
                    message: "A fee record already exists for this date range with a different daily rate"
                });
            }

        } else {
            // Create fee record
            const newFeeResult = await client.query(
                format(
                    `INSERT INTO %I.fees
                    (
                        allocation_id,
                        fee_type,
                        billing_month,
                        from_date,
                        to_date,
                        number_of_days,
                        rate,
                        total_amount,
                        paid_amount,
                        balance_amount,
                        status
                    )
                    VALUES (
                        $1::INTEGER,
                        $2::VARCHAR(20),
                        $3::DATE,
                        $4::DATE,
                        $5::DATE,
                        $6::INTEGER,
                        $7::NUMERIC(10,2),
                        $8::NUMERIC(10,2),
                        0,
                        $8::NUMERIC(10,2),
                        'PENDING'
                    )
                    RETURNING *`,
                    schemaName
                ),
                [
                    allocation.allocation_id,
                    normalizedFeeType,
                    billingMonthDate,
                    normalizedFeeType === "DAILY" ? from_date : null,
                    normalizedFeeType === "DAILY" ? to_date : null,
                    numberOfDays,
                    feeRate,
                    totalAmount
                ]
            );

            fee = newFeeResult.rows[0];
        }

        const currentBalance = Number(fee.balance_amount);
        const currentPaid = Number(fee.paid_amount);
        const paymentAmount = Math.round(Number(amount) * 100) / 100;

        // Check outstanding balance
        if (paymentAmount > currentBalance) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: `Payment amount cannot exceed the remaining balance of ${currentBalance}`
            });
        }

        const newPaidAmount = Math.round(
            (currentPaid + paymentAmount) * 100
        ) / 100;

        const newBalanceAmount = Math.round(
            (currentBalance - paymentAmount) * 100
        ) / 100;

        const newStatus =
            newBalanceAmount === 0 ? "PAID" : "PARTIAL";

        // Insert payment record
        const paymentResult = await client.query(
            format(
                `INSERT INTO %I.fee_payments
                (
                    fee_id,
                    amount,
                    payment_date,
                    payment_mode,
                    reference_note
                )
                VALUES (
                    $1::INTEGER,
                    $2::NUMERIC(10,2),
                    COALESCE($3::DATE, CURRENT_DATE),
                    $4::VARCHAR(30),
                    $5::TEXT
                )
                RETURNING *`,
                schemaName
            ),
            [
                fee.fee_id,
                paymentAmount,
                payment_date || null,
                paymentMode,
                reference_note?.trim() || null
            ]
        );

        // Update fee paid and balance amounts
        const updatedFeeResult = await client.query(
            format(
                `UPDATE %I.fees
                 SET paid_amount = $1::NUMERIC(10,2),
                     balance_amount = $2::NUMERIC(10,2),
                     status = $3::VARCHAR(20),
                     updated_at = CURRENT_TIMESTAMP
                 WHERE fee_id = $4::INTEGER
                 RETURNING *`,
                schemaName
            ),
            [
                newPaidAmount,
                newBalanceAmount,
                newStatus,
                fee.fee_id
            ]
        );

        await client.query("COMMIT");

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Fee collected successfully",
            data: {
                allocation_id: allocation.allocation_id,
                hosteller_id: Number(hosteller_id),
                fee: updatedFeeResult.rows[0],
                payment: paymentResult.rows[0]
            }
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Collect fee error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });

    } finally {
        if (client) {
            client.release();
        }
    }
};

// GET /fees
export const getAllFees = async (req, res) => {
    const schemaName = req.tenant?.schema_name;

    if (!schemaName) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Tenant information not found"
        });
    }

    const {
        hosteller_id,
        fee_type,
        status,
        billing_month
    } = req.query;

    try {
        const conditions = [];
        const values = [];

        // Filter by hosteller
        if (hosteller_id) {
            if (!/^[1-9]\d*$/.test(hosteller_id)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid hosteller ID"
                });
            }

            values.push(Number(hosteller_id));
            conditions.push(
                `ra.hosteller_id = $${values.length}::INTEGER`
            );
        }

        // Filter by fee type
        if (fee_type) {
            const normalizedFeeType = String(fee_type)
                .trim()
                .toUpperCase()
                .replace(/[\s-]+/g, "_");

            const validFeeTypes = [
                "MONTHLY",
                "DAILY",
                "DAY_WISE"
            ];

            if (!validFeeTypes.includes(normalizedFeeType)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid fee type"
                });
            }

            values.push(
                normalizedFeeType === "DAY_WISE"
                    ? "DAILY"
                    : normalizedFeeType
            );

            conditions.push(
                `f.fee_type = $${values.length}::VARCHAR(20)`
            );
        }

        // Filter by payment status
        if (status) {
            const normalizedStatus = String(status)
                .trim()
                .toUpperCase();

            if (
                !["PENDING", "PARTIAL", "PAID"].includes(
                    normalizedStatus
                )
            ) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid fee status"
                });
            }

            values.push(normalizedStatus);

            conditions.push(
                `f.status = $${values.length}::VARCHAR(20)`
            );
        }

        // Filter by billing month
        if (billing_month) {
            if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(billing_month)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Billing month must be in YYYY-MM format"
                });
            }

            values.push(`${billing_month}-01`);

            conditions.push(
                `f.billing_month = $${values.length}::DATE`
            );
        }

        const whereCondition = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

        const result = await databasePool.query(
            format(
                `SELECT
                    f.fee_id,
                    f.allocation_id,
                    ra.hosteller_id,
                    h.full_name,
                    h.phone,

                    r.room_id,
                    r.room_number,
                    r.floor_number,

                    b.building_id,
                    b.building_name,

                    f.fee_type,
                    f.billing_month,
                    f.from_date,
                    f.to_date,
                    f.number_of_days,
                    f.rate,
                    f.total_amount,
                    f.paid_amount,
                    f.balance_amount,
                    f.status,

                    f.created_at,
                    f.updated_at,

                    COALESCE(
                        p.payments,
                        '[]'::JSON
                    ) AS payments

                 FROM %I.fees f

                 INNER JOIN %I.room_allocations ra
                    ON ra.allocation_id = f.allocation_id

                 INNER JOIN %I.hostellers h
                    ON h.hosteller_id = ra.hosteller_id

                 INNER JOIN %I.rooms r
                    ON r.room_id = ra.room_id

                 LEFT JOIN %I.buildings b
                    ON b.building_id = r.building_id

                 LEFT JOIN LATERAL (
                    SELECT JSON_AGG(
                        JSON_BUILD_OBJECT(
                            'payment_id', fp.payment_id,
                            'amount', fp.amount,
                            'payment_date', fp.payment_date,
                            'payment_mode', fp.payment_mode,
                            'reference_note', fp.reference_note,
                            'created_at', fp.created_at
                        )
                        ORDER BY fp.payment_date DESC, fp.payment_id DESC
                    ) AS payments
                    FROM %I.fee_payments fp
                    WHERE fp.fee_id = f.fee_id
                 ) p ON TRUE

                 ${whereCondition}

                 ORDER BY f.created_at DESC, f.fee_id DESC`,
                schemaName,
                schemaName,
                schemaName,
                schemaName,
                schemaName,
                schemaName
            ),
            values
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Fees fetched successfully",
            totalRecords: result.rowCount,
            data: result.rows
        });

    } catch (error) {
        console.error("Get all fees error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

// GET /fees/payments
export const getPaymentHistory = async (req, res) => {
    const {
        hosteller_id,
        fee_id,
        payment_mode,
        from_date,
        to_date
    } = req.query;

    const schemaName = req.tenant?.schema_name;

    if (!schemaName) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Tenant schema not found"
        });
    }

    try {
        const conditions = [];
        const values = [];

        if (hosteller_id) {
            if (!/^[1-9]\d*$/.test(hosteller_id)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid hosteller ID"
                });
            }

            values.push(Number(hosteller_id));
            conditions.push(`ra.hosteller_id = $${values.length}`);
        }

        if (fee_id) {
            if (!/^[1-9]\d*$/.test(fee_id)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid fee ID"
                });
            }

            values.push(Number(fee_id));
            conditions.push(`f.fee_id = $${values.length}`);
        }

        if (payment_mode) {
            const mode = payment_mode.trim().toUpperCase().replace(/[\s-]+/g, "_");

            if (!["CASH", "UPI", "BANK_TRANSFER", "CARD", "CHEQUE"].includes(mode)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid payment mode"
                });
            }

            values.push(mode);
            conditions.push(`fp.payment_mode = $${values.length}`);
        }

        if (from_date) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(from_date)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid from date format. Use YYYY-MM-DD"
                });
            }

            values.push(from_date);
            conditions.push(`fp.payment_date >= $${values.length}::DATE`);
        }

        if (to_date) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(to_date)) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Invalid to date format. Use YYYY-MM-DD"
                });
            }

            values.push(to_date);
            conditions.push(`fp.payment_date <= $${values.length}::DATE`);
        }

        if (from_date && to_date && from_date > to_date) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "From date cannot be greater than to date"
            });
        }

        const whereClause = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

        const result = await databasePool.query(
            format(
                `SELECT
                    fp.payment_id,
                    fp.fee_id,
                    f.allocation_id,
                    ra.hosteller_id,
                    h.full_name,
                    h.phone,
                    b.building_name,
                    r.floor_number,
                    r.room_number,
                    f.fee_type,
                    f.billing_month,
                    f.from_date,
                    f.to_date,
                    f.number_of_days,
                    f.rate,
                    fp.amount AS payment_amount,
                    fp.payment_date,
                    fp.payment_mode,
                    fp.reference_note,
                    f.total_amount,
                    f.paid_amount,
                    f.balance_amount,
                    f.status AS fee_status,
                    fp.created_at
                FROM %I.fee_payments fp
                INNER JOIN %I.fees f
                    ON f.fee_id = fp.fee_id
                INNER JOIN %I.room_allocations ra
                    ON ra.allocation_id = f.allocation_id
                INNER JOIN %I.hostellers h
                    ON h.hosteller_id = ra.hosteller_id
                INNER JOIN %I.rooms r
                    ON r.room_id = ra.room_id
                INNER JOIN %I.buildings b
                    ON b.building_id = r.building_id
                ${whereClause}
                ORDER BY fp.payment_date DESC, fp.payment_id DESC`,
                schemaName,
                schemaName,
                schemaName,
                schemaName,
                schemaName,
                schemaName
            ),
            values
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Payment history fetched successfully",
            totalRecords: result.rows.length,
            data: result.rows
        });

    } catch (error) {
        console.error("Get payment history error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};
