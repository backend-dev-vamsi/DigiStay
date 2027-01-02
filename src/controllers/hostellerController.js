
import format from "pg-format";
import databasePool from "../config/database.js";

export const createHosteller = async (req, res) => {
    const {
        full_name,
        email,
        phone,
        aadhaar_number,
        emergency_contact_number,
        date_of_birth,
        address,
        joining_date
    } = req.body || {};

    if (
        !full_name?.trim() ||
        !phone?.trim() ||
        !joining_date ||
        !aadhaar_number ||
        !emergency_contact_number?.trim()
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Full name, phone, Aadhaar number, emergency contact number and joining date are required"
        });
    }

    if (!/^\d{12}$/.test(aadhaar_number.trim())) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Aadhaar number must contain exactly 12 digits"
        });
    }

    if (!/^\+?[0-9]{7,15}$/.test(phone.trim())) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid phone number is required"
        });
    }

    if (!/^\+?[0-9]{7,15}$/.test(emergency_contact_number.trim())) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid emergency contact number is required"
        });
    }

    const emailRegex = /^\S+@\S+\.\S+$/;

    if (email && !emailRegex.test(email.trim())) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid email is required"
        });
    }

    const schemaName = req.tenant.schema_name;

    const fullName = full_name.trim();
    const normalizedEmail = email?.trim().toLowerCase() || null;
    const phoneNumber = phone.trim();
    const aadhaarNumber = aadhaar_number.trim();
    const emergencyContact = emergency_contact_number.trim();
    const hostellerAddress = address?.trim() || null;

    try {
        const hostellerResult = await databasePool.query(
            format(
                `INSERT INTO %I.hostellers
                (
                    full_name,
                    email,
                    phone,
                    aadhaar_number,
                    emergency_contact_number,
                    date_of_birth,
                    address,
                    joining_date,
                    updated_at
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
                RETURNING *`,
                schemaName
            ),
            [
                fullName,
                normalizedEmail,
                phoneNumber,
                aadhaarNumber,
                emergencyContact,
                date_of_birth || null,
                hostellerAddress,
                joining_date
            ]
        );

        return res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Hosteller created successfully",
            data: hostellerResult.rows[0]
        });

    } catch (error) {
        console.error("Create hosteller error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
}; 

// GET hostellers
export const getHostellers = async (req, res) => {
    const schemaName = req.tenant.schema_name;

    try {
        const hostellerResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.hostellers
                 ORDER BY hosteller_id DESC`,
                schemaName
            )
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Hostellers retrieved successfully",
            data: hostellerResult.rows
        });
    } catch (error) {
        console.error("Get hostellers error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

// GET /hostellers/:hostellerId
export const getHostellerById = async (req, res) => {
    const { hostellerId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(hostellerId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid hosteller ID"
        });
    }

    try {
        const hostellerResult = await databasePool.query(
            format(
                `SELECT *
                 FROM %I.hostellers
                 WHERE hosteller_id = $1`,
                schemaName
            ),
            [Number(hostellerId)]
        );

        if (hostellerResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Hosteller not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Hosteller retrieved successfully",
            data: hostellerResult.rows[0]
        });
    } catch (error) {
        console.error("Get hosteller by ID error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

// PUT /hostellers/:hostellerId
export const updateHosteller = async (req, res) => {
    const { hostellerId } = req.params;

    const {
        full_name,
        email,
        phone,
        aadhaar_number,
        emergency_contact_number,
        date_of_birth,
        address,
        joining_date
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(hostellerId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid hosteller ID"
        });
    }

    // Check whether at least one field is provided
    if (
        full_name === undefined &&
        email === undefined &&
        phone === undefined &&
        aadhaar_number === undefined &&
        emergency_contact_number === undefined &&
        date_of_birth === undefined &&
        address === undefined &&
        joining_date === undefined
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    // Validate full name
    if (full_name !== undefined && !full_name.trim()) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Full name cannot be empty"
        });
    }

    // Validate phone
    if (
        phone !== undefined &&
        !/^\+?[0-9]{7,15}$/.test(phone.trim())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid phone number is required"
        });
    }

    // Validate Aadhaar
    if (
        aadhaar_number !== undefined &&
        !/^\d{12}$/.test(aadhaar_number.trim())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Aadhaar number must contain exactly 12 digits"
        });
    }

    // Validate emergency contact
    if (
        emergency_contact_number !== undefined &&
        !/^\+?[0-9]{7,15}$/.test(emergency_contact_number.trim())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid emergency contact number is required"
        });
    }

    // Validate email
    const emailRegex = /^\S+@\S+\.\S+$/;

    if (
        email !== undefined &&
        email !== null &&
        email.trim() !== "" &&
        !emailRegex.test(email.trim())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Valid email is required"
        });
    }

    try {
        // Check hosteller existence
        const existingHosteller = await databasePool.query(
            format(
                `SELECT hosteller_id
                 FROM %I.hostellers
                 WHERE hosteller_id = $1`,
                schemaName
            ),
            [Number(hostellerId)]
        );

        if (existingHosteller.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Hosteller not found"
            });
        }

        // Build dynamic update query
        const fields = [];
        const values = [];
        let index = 1;

        if (full_name !== undefined) {
            fields.push(`full_name = $${index++}`);
            values.push(full_name.trim());
        }

        if (email !== undefined) {
            fields.push(`email = $${index++}`);
            values.push(email?.trim().toLowerCase() || null);
        }

        if (phone !== undefined) {
            fields.push(`phone = $${index++}`);
            values.push(phone.trim());
        }

        if (aadhaar_number !== undefined) {
            fields.push(`aadhaar_number = $${index++}`);
            values.push(aadhaar_number.trim());
        }

        if (emergency_contact_number !== undefined) {
            fields.push(`emergency_contact_number = $${index++}`);
            values.push(emergency_contact_number.trim());
        }

        if (date_of_birth !== undefined) {
            fields.push(`date_of_birth = $${index++}`);
            values.push(date_of_birth || null);
        }

        if (address !== undefined) {
            fields.push(`address = $${index++}`);
            values.push(address?.trim() || null);
        }

        if (joining_date !== undefined) {
            fields.push(`joining_date = $${index++}`);
            values.push(joining_date);
        }

        fields.push(`updated_at = CURRENT_TIMESTAMP`);

        values.push(Number(hostellerId));

        const hostellerResult = await databasePool.query(
            format(
                `UPDATE %I.hostellers
                 SET ${fields.join(", ")}
                 WHERE hosteller_id = $${index}
                 RETURNING *`,
                schemaName
            ),
            values
        );

        const updatedHosteller = hostellerResult.rows[0];

        // Mask Aadhaar in the response
        if (updatedHosteller.aadhaar_number) {
            updatedHosteller.aadhaar_number =
                "********" + updatedHosteller.aadhaar_number.slice(-4);
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Hosteller updated successfully",
            data: updatedHosteller
        });

    } catch (error) {
        console.error("Update hosteller error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};

// DELETE /hostellers/:hostellerId
export const deleteHosteller = async (req, res) => {
    const { hostellerId } = req.params;
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(hostellerId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid hosteller ID"
        });
    }

    try {
        const hostellerResult = await databasePool.query(
            format(
                `DELETE FROM %I.hostellers
                 WHERE hosteller_id = $1
                 RETURNING *`,
                schemaName
            ),
            [Number(hostellerId)]
        );

        if (hostellerResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Hosteller not found"
            });
        }

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Hosteller deleted successfully",
            data: hostellerResult.rows[0]
        });

    } catch (error) {
        console.error("Delete hosteller error:", error);

        if (error.code === "23503") {
            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Hosteller Allocated to a room, cannot delete"
            });
        }

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};