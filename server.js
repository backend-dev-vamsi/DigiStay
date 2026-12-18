import express from "express";
import cors from "cors";
import envData from "./env.js";
import databasePool from "./src/config/database.js";
import globalErrorHandler from "./src/middleware/globalErrorHandler.js";
import notFound from "./src/middleware/notFound.js";
import authRouter from "./src/routes/authRoutes.js";
import buildingRouter from "./src/routes/buildingRoutes.js";
import hostellerRouter from "./src/routes/hostellerRoutes.js";
import feeRouter from "./src/routes/feeRoutes.js";
import expenseRouter from "./src/routes/expenseRoutes.js";
import messRouter from "./src/routes/messRoutes.js";
import roomRouter from "./src/routes/roomRoutes.js";
import roomAllocationRouter from "./src/routes/roomAllocationRoutes.js";
import reportRouter from "./src/routes/reportsRoutes.js";
import tenantRouter from "./src/routes/tenantRoutes.js";
import userRouter from "./src/routes/userRoutes.js";

const app = express();

app.use(express.json());
app.use(cors());

const port = envData.port;

app.get("/", (_, res) => {
  res.status(200).json({
    success: true,
    statusCode: 200,
    message: "Server is up and running"
  })
})

app.use("/auth", authRouter);
app.use("/users", userRouter);
app.use("/tenants", tenantRouter);
app.use("/buildings", buildingRouter); 
app.use("/rooms", roomRouter);
app.use("/hostellers", hostellerRouter);
app.use("/room-allocations", roomAllocationRouter);
app.use("/fees", feeRouter);
app.use("/expenses", expenseRouter);
app.use("/mess", messRouter);
app.use("/reports", reportRouter);


app.use(notFound);
app.use(globalErrorHandler);

const startServer = async () => {
  try {
    await databasePool.query("SELECT 1");
    console.log("Database connected successfully");

    app.listen(port, () => {
      console.log(`Server is running on http://localhost:${port}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error.message);
    process.exit(1);
  }
};

startServer();