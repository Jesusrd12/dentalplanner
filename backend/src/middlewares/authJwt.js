const jwt = require('jsonwebtoken');

function verifyToken(req, res, next) {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({ error: 'Se requiere un token Bearer.' });
  }

  try {
    const payload = jwt.verify(match[1], process.env.JWT_SECRET, {
      algorithms: ['HS256']
    });
    if (!payload || typeof payload !== 'object' || !payload.sub || typeof payload.role !== 'string') {
      return res.status(401).json({ error: 'El token no es válido o ha expirado.' });
    }

    req.user = payload;
    return next();
  } catch (error) {
    if (['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(error.name)) {
      return res.status(401).json({ error: 'El token no es válido o ha expirado.' });
    }
    return next(error);
  }
}

module.exports = verifyToken;
