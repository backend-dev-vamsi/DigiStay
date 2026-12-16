const checkRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return res.status(403).json({
      success: false,
      statusCode: 403,
      message: "You do not have permission to access this resource",
    });
  }

  next();
};

export default checkRole;