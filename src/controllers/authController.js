import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import envData from "../../env.js";
import databasePool from "../config/database.js";

const emailRegex = /^\S+@\S+\.\S+$/;

export const login = async (req, res) => {
  const { email, password } = req.body || {};

  if (!email?.trim() || !password?.trim()) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Email and password are required",
    });
  } 

  if (!emailRegex.test(email.trim())) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid email is required",
    });
  }

  try {
    const userResult = await databasePool.query(
      `SELECT
         u.user_id,
         u.tenant_id,
         u.full_name,
         u.email,
         u.password_hash,
         u.role,
         t.schema_name
       FROM public.users u
       INNER JOIN public.tenants t
         ON u.tenant_id = t.tenant_id
       WHERE u.email = $1
         AND t.status = 'ACTIVE'`,
      [email]
    );

    if (userResult.rowCount === 0) {
      return res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Invalid email or password",
      });
    }

    const user = userResult.rows[0];

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        statusCode: 401,
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      {
        user_id: user.user_id,
        tenant_id: user.tenant_id,
        schema_name: user.schema_name,
        role: user.role,
      },
      envData.jwtSecret,
      { expiresIn: "7d" }
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Login successful",
      data: {
        user: {
          user_id: user.user_id,
          tenant_id: user.tenant_id,
          schema_name: user.schema_name,
          full_name: user.full_name,
          email: user.email,
          role: user.role,
        },
        token,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};