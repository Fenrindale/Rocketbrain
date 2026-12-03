'use strict';

async function registerCoreWorkbenches(registerJava, registerDatabase, afterJava = async () => {}) {
  const java = registerJava();
  await afterJava(java);
  try {
    return { java, database: await registerDatabase() };
  } catch (databaseError) {
    return { java, databaseError };
  }
}

module.exports = { registerCoreWorkbenches };
