import bcrypt from "bcrypt";
import databasePool from "../config/database.js";

const emailRegex = /^\S+@\S+\.\S+$/;


export const createUser = async (req, res) => {
  const { full_name, email, mobile_number, password, role } = req.body || {};

  if (
    !full_name?.trim() ||
    !email?.trim() ||
    !mobile_number?.trim() ||
    !password ||
    !role
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "All fields are required",
    });
  }

  if (!emailRegex.test(email.trim())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid email is required",
    });
  }

  if (!/^\+?[0-9]{10,15}$/.test(mobile_number.trim())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid mobile number is required",
    });
  }

  const tenantId = req.user?.tenant_id;

  try {
    const tenantResult = await databasePool.query(
      `SELECT tenant_id
       FROM public.tenants
       WHERE tenant_id = $1
       AND status = 'ACTIVE'`,
      [tenantId]
    );

    if (tenantResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Tenant not found or inactive",
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const userResult = await databasePool.query(
      `INSERT INTO public.users
       (tenant_id, full_name, email, mobile_number, password_hash, role)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING user_id, tenant_id, full_name, email, mobile_number, role, created_at`,
      [
        tenantId,
        full_name.trim(),
        email.trim(),
        mobile_number.trim(),
        passwordHash,
        role,
      ]
    );

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "User created successfully",
      data: userResult.rows[0],
    });
  } catch (error) {
    console.error("Create user error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        success: true,
        statusCode: 409,
        message: "Email or mobile number already exists",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};