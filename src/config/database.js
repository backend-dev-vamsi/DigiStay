import pg from "pg";
import envData from "../../env.js";

const { Pool } = pg;

const databasePool = new Pool({
  connectionString: envData.databaseUrl,
  ssl:
    process.env.NODE_ENV === "production"
      ? { rejectUnauthorized: false }
      : false
});

databasePool.on("error", (databaseError) => {
  console.error("Unexpected database error:", databaseError);
});

export default databasePool;  