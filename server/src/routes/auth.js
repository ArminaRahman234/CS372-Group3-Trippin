const express = require('express');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const prisma = require('../db');

const router = express.Router();
const client = new OAuth2Client();

router.post('/google', async (req, res) => {
  const { credential } = req.body || {};
  if (!credential || typeof credential !== 'string') {
    return res.status(400).json({ error: 'Google credential token is required' });
  }

  const audience = process.env.GOOGLE_CLIENT_ID;
  const jwtSecret = process.env.JWT_SECRET;
  if (!audience || !jwtSecret) {
    return res.status(500).json({ error: 'Server OAuth configuration is incomplete' });
  }

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience,
    });
    payload = ticket.getPayload();
  } catch {
    return res.status(401).json({ error: 'Invalid Google token' });
  }

  if (!payload || !payload.sub || !payload.email) {
    return res.status(401).json({ error: 'Google token missing required user info' });
  }

  const googleId = payload.sub;
  const email = payload.email.toLowerCase();
  const name = payload.name || null;

  let user = await prisma.user.findUnique({ where: { googleId } });

  if (!user) {
    const existingByEmail = await prisma.user.findUnique({ where: { email } });
    if (existingByEmail) {
      user = await prisma.user.update({
        where: { id: existingByEmail.id },
        data: {
          googleId: existingByEmail.googleId || googleId,
          name: existingByEmail.name || name,
        },
      });
    } else {
      user = await prisma.user.create({
        data: {
          googleId,
          email,
          name,
        },
      });
    }
  }

  const token = jwt.sign(
    { userId: user.id, email: user.email },
    jwtSecret,
    { expiresIn: '7d' }
  );

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
    },
  });
});

module.exports = router;