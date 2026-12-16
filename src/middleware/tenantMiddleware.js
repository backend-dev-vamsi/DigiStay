import databasePool from "../config/database.js";

const tenantMiddleware = async (req, res, next) => {
  const tenantId = req.user?.tenant_id;

  if (!tenantId || !/^[1-9]\d*$/.test(String(tenantId))) {
    return res.status(401).json({
      success: false,
      statusCode: 401,
      message: "Valid tenant information is required",
    });
  }

  try {
    const tenantResult = await databasePool.query(
      `SELECT tenant_id, hostel_name, schema_name
       FROM public.tenants
       WHERE tenant_id = $1
       AND status = 'ACTIVE'`,
      [tenantId]
    );

    if (tenantResult.rowCount === 0) {
      return res.status(403).json({
        success: false,
        statusCode: 403,
        message: "Tenant not found or inactive",
      });
    }

    req.tenant = tenantResult.rows[0];

    next();
  } catch (error) {
    console.error("Tenant middleware error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export default tenantMiddleware;