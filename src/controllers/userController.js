import bcrypt from "bcrypt";
import databasePool from "../config/database.js";
import format from "pg-format";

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


export const getAllUsers = async (req, res) => {
  const tenantId = req.user?.tenant_id;

  if (!tenantId) {
    return res.status(401).json({
      success: false,
      statusCode: 401,
      message: "Tenant information not found"
    });
  }

  try {
    const result = await databasePool.query(
      `SELECT
          user_id,
          full_name,
          email,
          mobile_number,
          role,
          tenant_id,
          created_at
       FROM public.users
       WHERE tenant_id = $1
       ORDER BY user_id DESC`,
      [tenantId]
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Users retrieved successfully",
      data: result.rows
    });

  } catch (error) {
    console.error("Get all users error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error"
    });
  }
};

export const getUserById = async (req, res) => {
  const { userId } = req.params;

  if (!/^[1-9]\d*$/.test(userId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid user ID",
    });
  }

  try {
    const result = await databasePool.query(
      `SELECT
         user_id,
         full_name,
         email,
         mobile_number,
         role,
         created_at,
         updated_at
       FROM public.users
       WHERE user_id = $1`,
      [Number(userId)]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "User retrieved successfully",
      data: result.rows[0],
    });

  } catch (error) {
    console.error("Get user by ID error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const updateUserById = async (req, res) => {
  const { userId } = req.params;
  const { full_name, email, mobile_number, password } = req.body || {};

  if (!/^[1-9]\d*$/.test(userId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid user ID",
    });
  }

  const fields = [];
  const values = [];

  if (full_name !== undefined) {
    if (typeof full_name !== "string" || !full_name.trim()) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Full name cannot be empty",
      });
    }

    values.push(full_name.trim());
    fields.push(`full_name = $${values.length}`);
  }

  if (email !== undefined) {
    if (
      typeof email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(email.trim())
    ) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Invalid email address",
      });
    }

    values.push(email.trim());
    fields.push(`email = $${values.length}`);
  }

  if (mobile_number !== undefined) {
    if (
      mobile_number !== null &&
      (typeof mobile_number !== "string" ||
        !/^\+?[0-9]{7,15}$/.test(mobile_number.trim()))
    ) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Invalid mobile number",
      });
    }

    values.push(mobile_number === null ? null : mobile_number.trim());
    fields.push(`mobile_number = $${values.length}`);
  }

  if (password !== undefined) {
    if (typeof password !== "string" || password.length < 8) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Password must be at least 8 characters long",
      });
    }
  }

  if (
    fields.length === 0 &&
    password === undefined
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "At least one field is required to update",
    });
  }

  try {
    const existingUser = await databasePool.query(
      `SELECT user_id, role
       FROM public.users
       WHERE user_id = $1`,
      [Number(userId)]
    );

    if (existingUser.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "User not found",
      });
    }

    if (existingUser.rows[0].role !== "WARDEN") {
      return res.status(403).json({
        success: false,
        statusCode: 403,
        message: "Admin users cannot be updated",
      });
    }

    if (email !== undefined) {
      const duplicateEmail = await databasePool.query(
        `SELECT user_id
         FROM public.users
         WHERE LOWER(email) = LOWER($1)
         AND user_id != $2`,
        [email.trim(), Number(userId)]
      );

      if (duplicateEmail.rowCount > 0) {
        return res.status(409).json({
          success: false,
          statusCode: 409,
          message: "Email already exists",
        });
      }
    }

    if (password !== undefined) {
      const hashedPassword = await bcrypt.hash(password, 10);
      values.push(hashedPassword);
      fields.push(`password_hash = $${values.length}`);
    }

    fields.push("updated_at = CURRENT_TIMESTAMP");

    values.push(Number(userId));

    const result = await databasePool.query(
      `UPDATE public.users
       SET ${fields.join(", ")}
       WHERE user_id = $${values.length}
       RETURNING
         user_id,
         full_name,
         email,
         mobile_number,
         role,
         created_at,
         updated_at`,
      values
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "User updated successfully",
      data: result.rows[0],
    });

  } catch (error) {
    console.error("Update user error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Email already exists",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};


export const deleteUserById = async (req, res) => {
  const { userId } = req.params;

  if (!/^[1-9]\d*$/.test(userId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid user ID",
    });
  }

  try {
    const existingUser = await databasePool.query(
      `SELECT user_id, role
       FROM public.users
       WHERE user_id = $1`,
      [Number(userId)]
    );

    if (existingUser.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "User not found",
      });
    }

    if (existingUser.rows[0].role !== "WARDEN") {
      return res.status(403).json({
        success: false,
        statusCode: 403,
        message: "Admin users cannot be deleted",
      });
    }

    const result = await databasePool.query(
      `DELETE FROM public.users
       WHERE user_id = $1
       RETURNING user_id, full_name, email, mobile_number, role`,
      [Number(userId)]
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "User deleted successfully",
      data: result.rows[0],
    });

  } catch (error) {
    console.error("Delete user error:", error);

    if (error.code === "23503") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "User cannot be deleted because related records exist",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};





