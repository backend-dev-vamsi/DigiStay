
import format from "pg-format";
import databasePool from "../config/database.js";

// POST /mess/time-slots
export const createMealTimeSlot = async (req, res) => {
    const {
        slot_name,
        start_time,
        end_time
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (!slot_name?.trim() || !start_time || !end_time) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Slot name, start time and end time are required"
        });
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

    if (!timeRegex.test(start_time) || !timeRegex.test(end_time)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid time format. Use HH:MM or HH:MM:SS"
        });
    }

    if (start_time >= end_time) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "End time must be later than start time"
        });
    }

    try {
        const slotResult = await databasePool.query(
            format(
                `INSERT INTO %I.mess_time_slots
                (
                    slot_name,
                    start_time,
                    end_time
                )
                VALUES ($1, $2, $3)
                RETURNING *`,
                schemaName
            ),
            [
                slot_name.trim(),
                start_time,
                end_time
            ]
        );

        return res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Meal time slot created successfully",
            data: slotResult.rows[0]
        });

    } catch (error) {
        console.error("Create meal time slot error:", error);

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Meal time slot already exists"
            });
        }

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const getAllMealTimeSlots = async (req, res) => {
    const schemaName = req.tenant.schema_name;

    try {
        const slotResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.mess_time_slots
                 ORDER BY start_time ASC, slot_id ASC`,
                schemaName
            )
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Meal time slots retrieved successfully",
            data: slotResult.rows
        });

    } catch (error) {
        console.error("Get all meal time slots error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const getMealTimeSlotById = async (req, res) => {
    const { slotId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(slotId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid meal time slot ID"
        });
    }

    try {
        const slotResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.mess_time_slots
                 WHERE slot_id = $1`,
                schemaName
            ),
            [Number(slotId)]
        );

        if (slotResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Meal time slot not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Meal time slot retrieved successfully",
            data: slotResult.rows[0]
        });

    } catch (error) {
        console.error("Get meal time slot by ID error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const updateMealTimeSlot = async (req, res) => {
    const { slotId } = req.params;

    const {
        slot_name,
        start_time,
        end_time,
        status
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(slotId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid meal time slot ID"
        });
    }

    if (Object.keys(req.body || {}).length === 0) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    if (slot_name !== undefined && !slot_name.trim()) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Slot name cannot be empty"
        });
    }

    const timeRegex = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

    if (
        start_time !== undefined &&
        !timeRegex.test(start_time)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid start time format"
        });
    }

    if (
        end_time !== undefined &&
        !timeRegex.test(end_time)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid end time format"
        });
    }

    if (
        status !== undefined &&
        !["ACTIVE", "INACTIVE"].includes(status.toUpperCase())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Status must be ACTIVE or INACTIVE"
        });
    }

    try {
        const existingResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.mess_time_slots
                 WHERE slot_id = $1`,
                schemaName
            ),
            [Number(slotId)]
        );

        if (existingResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Meal time slot not found"
            });
        }

        const existingSlot = existingResult.rows[0];

        const updatedStartTime = start_time ?? existingSlot.start_time;
        const updatedEndTime = end_time ?? existingSlot.end_time;

        if (updatedStartTime >= updatedEndTime) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "End time must be later than start time"
            });
        }

        const slotResult = await databasePool.query(
            format(
                `UPDATE %I.mess_time_slots
                 SET
                    slot_name = COALESCE($1, slot_name),
                    start_time = COALESCE($2, start_time),
                    end_time = COALESCE($3, end_time),
                    status = COALESCE($4, status),
                    updated_at = CURRENT_TIMESTAMP
                 WHERE slot_id = $5
                 RETURNING *`,
                schemaName
            ),
            [
                slot_name !== undefined ? slot_name.trim() : null,
                start_time ?? null,
                end_time ?? null,
                status !== undefined ? status.toUpperCase() : null,
                Number(slotId)
            ]
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Meal time slot updated successfully",
            data: slotResult.rows[0]
        });

    } catch (error) {
        console.error("Update meal time slot error:", error);

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Meal time slot name already exists"
            });
        }

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const deleteMealTimeSlot = async (req, res) => {
    const { slotId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(slotId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid meal time slot ID"
        });
    }

    try {
        const slotResult = await databasePool.query(
            format(
                `SELECT slot_id
                 FROM %I.mess_time_slots
                 WHERE slot_id = $1`,
                schemaName
            ),
            [Number(slotId)]
        );

        if (slotResult.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Meal time slot not found"
            });
        }

        const menuResult = await databasePool.query(
            format(
                `SELECT weekly_menu_id
                 FROM %I.mess_weekly_menu
                 WHERE slot_id = $1
                 LIMIT 1`,
                schemaName
            ),
            [Number(slotId)]
        );

        if (menuResult.rowCount > 0) {
            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Meal time slot cannot be deleted because it is used in the weekly menu"
            });
        }

        const deleteResult = await databasePool.query(
            format(
                `DELETE FROM %I.mess_time_slots
                 WHERE slot_id = $1
                 RETURNING *`,
                schemaName
            ),
            [Number(slotId)]
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Meal time slot deleted successfully",
            data: deleteResult.rows[0]
        });

    } catch (error) {
        console.error("Delete meal time slot error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

export const createWeeklyMenu = async (req, res) => {
    const {
        slot_id,
        day_of_week,
        food_items,
        description
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (
        !slot_id ||
        !Number.isInteger(Number(slot_id)) ||
        Number(slot_id) <= 0
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid meal time slot ID is required"
        });
    }

    if (
        !Number.isInteger(Number(day_of_week)) ||
        Number(day_of_week) < 0 ||
        Number(day_of_week) > 6
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Day of week must be between 0 and 6"
        });
    }

    if (
        !Array.isArray(food_items) ||
        food_items.length === 0 ||
        food_items.some(
            item => typeof item !== "string" || !item.trim()
        )
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Food items must be a non-empty array of strings"
        });
    }

    if (
        description !== undefined &&
        description !== null &&
        typeof description !== "string"
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Description must be a string"
        });
    }

    try {
        const slotQuery = format(
            `SELECT slot_id, slot_name
             FROM %I.mess_time_slots
             WHERE slot_id = $1
             AND status = 'ACTIVE'`,
            schemaName
        );

        const slotResult = await databasePool.query(
            slotQuery,
            [slot_id]
        );

        if (slotResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Active meal time slot not found"
            });
        }

        const insertQuery = format(
            `INSERT INTO %I.mess_weekly_menu
             (slot_id, day_of_week, food_items, description)
             VALUES ($1, $2, $3::JSONB, $4)
             RETURNING *`,
            schemaName
        );

        const result = await databasePool.query(
            insertQuery,
            [
                slot_id,
                day_of_week,
                JSON.stringify(food_items.map(item => item.trim())),
                description?.trim() || null
            ]
        );

        return res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Weekly menu created successfully",
            data: result.rows[0]
        });

    } catch (error) {
        console.error("Create weekly menu error:", error);

        if (error.code === "23505") {
            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Weekly menu already exists for this meal slot and day"
            });
        }

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};


export const getAllWeeklyMenu = async (req, res) => {
    const schemaName = req.tenant.schema_name;

    try {
        const query = format(
            `SELECT
                wm.weekly_menu_id,
                wm.slot_id,
                mts.slot_name,
                mts.start_time,
                mts.end_time,
                wm.day_of_week,
                CASE wm.day_of_week
                    WHEN 0 THEN 'Sunday'
                    WHEN 1 THEN 'Monday'
                    WHEN 2 THEN 'Tuesday'
                    WHEN 3 THEN 'Wednesday'
                    WHEN 4 THEN 'Thursday'
                    WHEN 5 THEN 'Friday'
                    WHEN 6 THEN 'Saturday'
                END AS day_name,
                wm.food_items,
                wm.description,
                wm.created_at,
                wm.updated_at
            FROM %I.mess_weekly_menu wm
            INNER JOIN %I.mess_time_slots mts
                ON wm.slot_id = mts.slot_id
            WHERE mts.status = 'ACTIVE'
            ORDER BY
                wm.day_of_week ASC,
                mts.start_time ASC`,
            schemaName,
            schemaName
        );

        const result = await databasePool.query(query);

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Weekly menu fetched successfully",
            data: result.rows
        });

    } catch (error) {
        console.error("Get all weekly menu error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};


export const getWeeklyMenuById = async (req, res) => {
    const { weeklyMenuId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (
        !/^[1-9]\d*$/.test(weeklyMenuId)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid weekly menu ID is required"
        });
    }

    try {
        const query = format(
            `SELECT
                wm.weekly_menu_id,
                wm.slot_id,
                mts.slot_name,
                mts.start_time,
                mts.end_time,
                wm.day_of_week,
                CASE wm.day_of_week
                    WHEN 0 THEN 'Sunday'
                    WHEN 1 THEN 'Monday'
                    WHEN 2 THEN 'Tuesday'
                    WHEN 3 THEN 'Wednesday'
                    WHEN 4 THEN 'Thursday'
                    WHEN 5 THEN 'Friday'
                    WHEN 6 THEN 'Saturday'
                END AS day_name,
                wm.food_items,
                wm.description,
                wm.created_at,
                wm.updated_at
            FROM %I.mess_weekly_menu wm
            INNER JOIN %I.mess_time_slots mts
                ON wm.slot_id = mts.slot_id
            WHERE wm.weekly_menu_id = $1`,
            schemaName,
            schemaName
        );

        const result = await databasePool.query(
            query,
            [weeklyMenuId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Weekly menu not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Weekly menu fetched successfully",
            data: result.rows[0]
        });

    } catch (error) {
        console.error("Get weekly menu by ID error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};


export const updateWeeklyMenu = async (req, res) => {
    const { weeklyMenuId } = req.params;
    const { food_items, description } = req.body || {};
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(weeklyMenuId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid weekly menu ID is required"
        });
    }

    if (food_items === undefined && description === undefined) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    if (food_items !== undefined) {
        if (
            !Array.isArray(food_items) ||
            food_items.length === 0 ||
            food_items.some(
                item => typeof item !== "string" || !item.trim()
            )
        ) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Food items must be a non-empty array of strings"
            });
        }
    }

    if (
        description !== undefined &&
        description !== null &&
        typeof description !== "string"
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Description must be a string"
        });
    }

    try {
        const checkQuery = format(
            `SELECT weekly_menu_id
             FROM %I.mess_weekly_menu
             WHERE weekly_menu_id = $1`,
            schemaName
        );

        const checkResult = await databasePool.query(
            checkQuery,
            [weeklyMenuId]
        );

        if (checkResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Weekly menu not found"
            });
        }

        const updateQuery = format(
            `UPDATE %I.mess_weekly_menu
             SET
                food_items = COALESCE($1::JSONB, food_items),
                description = CASE
                    WHEN $2::BOOLEAN THEN $3
                    ELSE description
                END,
                updated_at = CURRENT_TIMESTAMP
             WHERE weekly_menu_id = $4
             RETURNING *`,
            schemaName
        );

        const result = await databasePool.query(
            updateQuery,
            [
                food_items !== undefined
                    ? JSON.stringify(food_items.map(item => item.trim()))
                    : null,
                description !== undefined,
                description?.trim() ?? null,
                weeklyMenuId
            ]
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Weekly menu updated successfully",
            data: result.rows[0]
        });

    } catch (error) {
        console.error("Update weekly menu error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};




