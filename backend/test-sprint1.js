// The smoke suite shares the isolated database and email capture used by Sprint 2.
require('./test-sprint2').runSuite({ smokeOnly: true }).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
