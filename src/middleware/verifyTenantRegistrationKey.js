export const verifyTenantRegistrationKey = (req, res, next) => {
  const apiKey = req.headers["x-registration-key"];

  if (!apiKey || apiKey !== process.env.TENANT_REGISTRATION_KEY) {
    return res.status(403).json({
      success: false,
      statusCode: 403,
      message: "Unauthorized access",
    });
  }

  next();
};

