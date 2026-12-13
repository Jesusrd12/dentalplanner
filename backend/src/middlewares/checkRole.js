function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'No tiene permisos para realizar esta acción.' });
    }
    return next();
  };
}

module.exports = authorizeRoles;
