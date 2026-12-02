'use strict';

async function registerCoreWorkbenches(registerJava, registerDatabase) {
  const java = registerJava();
  try {
    return { java, database: await registerDatabase() };
  } catch (databaseError) {
    return { java, databaseError };
  }
}

module.exports = { registerCoreWorkbenches };
