const { endpoint } = require('../utils/http');
const { getProfile } = require('../services/profiles');
async function account(user) {
  const {
    id,
    email,
    role,
    phone,
    status,
    email_verified: emailVerified,
    super_admin: superAdmin,
  } = user;
  const profile = await getProfile(user);
  return {
    id,
    email,
    role,
    phone,
    status,
    emailVerified,
    superAdmin,
    profile,
    fullName: profile?.fullName || profile?.name,
    avatar: profile?.avatar || profile?.logo,
  };
}
module.exports = { account, getMe: endpoint((req) => account(req.user)) };
