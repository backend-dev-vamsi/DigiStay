import "dotenv/config";

const requiredKeys = ["DATABASE_URL", "JWT_SECRET"];

const missingKeys = requiredKeys.filter(
  (key) => !process.env[key]?.trim()
);

if (missingKeys.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingKeys.join(", ")}`
  );
}

const envData = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
};

export default envData;