
import format from "pg-format";
import databasePool from "../config/database.js";

// POST /expenses
export const createExpense = async (req, res) => {
    const {
        expense_title,
        category,
        amount,
        expense_date,
        payment_mode,
        vendor_name,
        description,
        receipt_url
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (!expense_title?.trim() || !category?.trim() || amount === undefined || amount === null || amount === "") {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Expense title, category and amount are required"
        });
    }

    if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Amount must be a valid positive number"
        });
    }

    const validPaymentModes = [
        "CASH",
        "UPI",
        "BANK_TRANSFER",
        "CARD",
        "CHEQUE"
    ];

    const normalizedPaymentMode = payment_mode
        ? payment_mode.trim().toUpperCase()
        : null;

    if (
        normalizedPaymentMode &&
        !validPaymentModes.includes(normalizedPaymentMode)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid payment mode"
        });
    }

    if (expense_date && !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Expense date must be in YYYY-MM-DD format"
        });
    }

    try {
        const expenseResult = await databasePool.query(
            format(
                `INSERT INTO %I.expenses
                (
                    expense_title,
                    category,
                    amount,
                    expense_date,
                    payment_mode,
                    vendor_name,
                    description,
                    receipt_url,
                    updated_at
                )
                VALUES ($1, $2, $3, COALESCE($4::DATE, CURRENT_DATE), $5, $6, $7, $8, CURRENT_TIMESTAMP)
                RETURNING *`,
                schemaName
            ),
            [
                expense_title.trim(),
                category.trim(),
                Number(amount),
                expense_date || null,
                normalizedPaymentMode,
                vendor_name?.trim() || null,
                description?.trim() || null,
                receipt_url || null
            ]
        );

        return res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Expense created successfully",
            data: expenseResult.rows[0]
        });

    } catch (error) {
        console.error("Create expense error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const getAllExpenses = async (req, res) => {
    const schemaName = req.tenant.schema_name;

    const {
        page = 1,
        limit = 10,
        category,
        payment_mode,
        from_date,
        to_date
    } = req.query;

    if (
        !/^[1-9]\d*$/.test(String(page)) ||
        !/^[1-9]\d*$/.test(String(limit)) ||
        Number(limit) > 100
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid page or limit"
        });
    }

    if (
        (from_date && !/^\d{4}-\d{2}-\d{2}$/.test(from_date)) ||
        (to_date && !/^\d{4}-\d{2}-\d{2}$/.test(to_date))
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Dates must be in YYYY-MM-DD format"
        });
    }

    if (from_date && to_date && from_date > to_date) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "From date cannot be greater than to date"
        });
    }

    const pageNumber = Number(page);
    const limitNumber = Number(limit);
    const offset = (pageNumber - 1) * limitNumber;

    try {
        let conditions = [];
        let values = [];
        let index = 1;

        if (category?.trim()) {
            conditions.push(`LOWER(category) = LOWER($${index})`);
            values.push(category.trim());
            index++;
        }

        if (payment_mode?.trim()) {
            conditions.push(`payment_mode = $${index}`);
            values.push(payment_mode.trim().toUpperCase());
            index++;
        }

        if (from_date) {
            conditions.push(`expense_date >= $${index}::DATE`);
            values.push(from_date);
            index++;
        }

        if (to_date) {
            conditions.push(`expense_date <= $${index}::DATE`);
            values.push(to_date);
            index++;
        }

        const whereClause = conditions.length
            ? `WHERE ${conditions.join(" AND ")}`
            : "";

        const countResult = await databasePool.query(
            format(
                `SELECT COUNT(*)::INTEGER AS total_records
                 FROM %I.expenses
                 ${whereClause}`,
                schemaName
            ),
            values
        );

        const expenseResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.expenses
                 ${whereClause}
                 ORDER BY expense_date DESC, expense_id DESC
                 LIMIT $${index} OFFSET $${index + 1}`,
                schemaName
            ),
            [...values, limitNumber, offset]
        );

        const totalRecords = countResult.rows[0].total_records;

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Expenses retrieved successfully",
            data: expenseResult.rows,
            pagination: {
                total_records: totalRecords,
                current_page: pageNumber,
                per_page: limitNumber,
                total_pages: Math.ceil(totalRecords / limitNumber)
            }
        });

    } catch (error) {
        console.error("Get all expenses error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const getExpenseById = async (req, res) => {
    const { expenseId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(expenseId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid expense ID"
        });
    }

    try {
        const expenseResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.expenses
                 WHERE expense_id = $1`,
                schemaName
            ),
            [Number(expenseId)]
        );

        if (expenseResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Expense not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Expense retrieved successfully",
            data: expenseResult.rows[0]
        });

    } catch (error) {
        console.error("Get expense by ID error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const updateExpense = async (req, res) => {
    const { expenseId } = req.params;

    const {
        expense_title,
        category,
        amount,
        expense_date,
        payment_mode,
        vendor_name,
        description,
        receipt_url
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(expenseId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid expense ID"
        });
    }

    if (Object.keys(req.body || {}).length === 0) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    if (expense_title !== undefined && !expense_title.trim()) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Expense title cannot be empty"
        });
    }

    if (category !== undefined && !category.trim()) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Category cannot be empty"
        });
    }

    if (
        amount !== undefined &&
        (!Number.isFinite(Number(amount)) || Number(amount) <= 0)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Amount must be a valid positive number"
        });
    }

    const validPaymentModes = [
        "CASH",
        "UPI",
        "BANK_TRANSFER",
        "CARD",
        "CHEQUE"
    ];

    const normalizedPaymentMode = payment_mode !== undefined
        ? payment_mode?.trim().toUpperCase() || null
        : null;

    if (
        normalizedPaymentMode &&
        !validPaymentModes.includes(normalizedPaymentMode)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid payment mode"
        });
    }

    if (
        expense_date !== undefined &&
        expense_date !== null &&
        !/^\d{4}-\d{2}-\d{2}$/.test(expense_date)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Expense date must be in YYYY-MM-DD format"
        });
    }

    try {
        const expenseResult = await databasePool.query(
            format(
                `UPDATE %I.expenses
                 SET
                    expense_title = COALESCE($1, expense_title),
                    category = COALESCE($2, category),
                    amount = COALESCE($3, amount),
                    expense_date = COALESCE($4::DATE, expense_date),
                    payment_mode = COALESCE($5, payment_mode),
                    vendor_name = COALESCE($6, vendor_name),
                    description = COALESCE($7, description),
                    receipt_url = COALESCE($8, receipt_url),
                    updated_at = CURRENT_TIMESTAMP
                 WHERE expense_id = $9
                 RETURNING *`,
                schemaName
            ),
            [
                expense_title !== undefined ? expense_title.trim() : null,
                category !== undefined ? category.trim() : null,
                amount !== undefined ? Number(amount) : null,
                expense_date || null,
                normalizedPaymentMode,
                vendor_name !== undefined ? vendor_name : null,
                description !== undefined ? description : null,
                receipt_url !== undefined ? receipt_url : null,
                Number(expenseId)
            ]
        );

        if (expenseResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Expense not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Expense updated successfully",
            data: expenseResult.rows[0]
        });

    } catch (error) {
        console.error("Update expense error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
}; 

export const deleteExpense = async (req, res) => {
    const { expenseId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(expenseId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid expense ID"
        });
    }

    try {
        const expenseResult = await databasePool.query(
            format(
                `DELETE FROM %I.expenses
                 WHERE expense_id = $1
                 RETURNING *`,
                schemaName
            ),
            [Number(expenseId)]
        );

        if (expenseResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Expense not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Expense deleted successfully",
            data: expenseResult.rows[0]
        });

    } catch (error) {
        console.error("Delete expense error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};
