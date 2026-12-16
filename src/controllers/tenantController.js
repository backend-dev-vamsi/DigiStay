import bcrypt from "bcrypt";
import format from "pg-format";
import databasePool from "../config/database.js";

const emailRegex = /^\S+@\S+\.\S+$/;

export const registerTenant = async (req, res) => {
  const {
    hostel_name,
    schema_name,
    email,
    phone,
    full_name,
    password,
  } = req.body;

  if (
    !hostel_name?.trim() ||
    !schema_name?.trim() ||
    !email?.trim() ||
    !full_name?.trim() ||
    !password
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "All required fields must be provided",
    });
  }

  if (!emailRegex.test(email.trim())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid email is required",
    });
  }

  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema_name.trim().toLowerCase())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid schema name",
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Password must be at least 8 characters",
    });
  }

  if (phone && !/^\+?[0-9]{7,15}$/.test(phone.trim())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid phone number is required",
    });
  }

  const hostelName = hostel_name.trim();
  const schemaName = schema_name.trim().toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();
  const fullName = full_name.trim();
  const phoneNumber = phone?.trim() || null;

  let databaseClient;
  let transactionStarted = false;

  try {
    const passwordHash = await bcrypt.hash(password, 12);

    databaseClient = await databasePool.connect();

    await databaseClient.query("BEGIN");
    transactionStarted = true;

    const tenantResult = await databaseClient.query(
      `INSERT INTO public.tenants
      (hostel_name, schema_name, email, phone)
      VALUES ($1, $2, $3, $4)
      RETURNING tenant_id, hostel_name, schema_name, email, phone, status, created_at`
      [hostelName, schemaName, normalizedEmail, phoneNumber]
    );

    const tenant = tenantResult.rows[0];

    await databaseClient.query(
      format("CREATE SCHEMA %I", schemaName)
    );

    const adminResult = await databaseClient.query(
      `INSERT INTO public.users
        (tenant_id, full_name, email, password_hash, role)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING user_id, tenant_id, full_name, email, role`,
      [
        tenant.tenant_id,
        fullName,
        normalizedEmail,
        passwordHash,
        "ADMIN",
      ]
    );

    await databaseClient.query("COMMIT");
    transactionStarted = false;

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Hostel and admin registered successfully",
      data: {
        tenant,
        admin: adminResult.rows[0],
      },
    });
  } catch (error) {
    if (transactionStarted && databaseClient) {
      try {
        await databaseClient.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Transaction rollback failed:", rollbackError);
      }
    }

    console.error("Tenant registration error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Schema name or admin email already exists",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  } finally {
    databaseClient?.release();
  }
};