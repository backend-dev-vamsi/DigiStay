import format from "pg-format";
import databasePool from "../config/database.js";

// POST /room-allocations
export const createRoomAllocation = async (req, res) => {
  const { hosteller_id, room_id, allocation_date, fee_plan, number_of_days } =
    req.body || {};

  const schemaName = req.tenant.schema_name;

  let client;

  // Validate hosteller ID
  if (
    !hosteller_id ||
    !Number.isInteger(Number(hosteller_id)) ||
    Number(hosteller_id) < 1
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid hosteller ID is required",
    });
  }

  // Validate room ID
  if (!room_id || !Number.isInteger(Number(room_id)) || Number(room_id) < 1) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid room ID is required",
    });
  }

  // Validate fee plan
  if (!fee_plan || !["MONTHLY", "DAY_WISE"].includes(fee_plan)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Fee plan must be MONTHLY or DAY_WISE",
    });
  }

  // Validate number of days
  if (fee_plan === "DAY_WISE") {
    if (
      number_of_days === undefined ||
      number_of_days === null ||
      number_of_days === "" ||
      !Number.isInteger(Number(number_of_days)) ||
      Number(number_of_days) < 1
    ) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Valid number of days is required for DAY_WISE fee plan",
      });
    }
  }

  // Validate allocation date
  if (allocation_date) {
    const validDate =
      typeof allocation_date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(allocation_date) &&
      !isNaN(new Date(`${allocation_date}T00:00:00Z`).getTime()) &&
      new Date(`${allocation_date}T00:00:00Z`).toISOString().slice(0, 10) ===
        allocation_date;

    if (!validDate) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Invalid allocation date. Use YYYY-MM-DD",
      });
    }
  }

  try {
    client = await databasePool.connect();

    // Start transaction
    await client.query("BEGIN");

    // Check hosteller existence
    const hostellerResult = await client.query(
      format(
        `SELECT hosteller_id
                 FROM %I.hostellers
                 WHERE hosteller_id = $1
                 FOR UPDATE`,
        schemaName,
      ),
      [Number(hosteller_id)],
    );

    if (hostellerResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Hosteller not found",
      });
    }

    // Check existing active or vacating allocation
    const existingAllocationResult = await client.query(
      format(
        `SELECT allocation_id, status
                 FROM %I.room_allocations
                 WHERE hosteller_id = $1
                   AND status IN ('ACTIVE', 'VACATING')
                 LIMIT 1`,
        schemaName,
      ),
      [Number(hosteller_id)],
    );

    if (existingAllocationResult.rowCount > 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Hosteller already has an active or vacating room allocation",
      });
    }

    // Check room existence and lock room record
    const roomResult = await client.query(
      format(
        `SELECT room_id, capacity, available_capacity
                 FROM %I.rooms
                 WHERE room_id = $1
                 FOR UPDATE`,
        schemaName,
      ),
      [Number(room_id)],
    );

    if (roomResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room not found",
      });
    }

    const room = roomResult.rows[0];

    // Check room availability
    if (Number(room.available_capacity) <= 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Room has no available capacity",
      });
    }

    // Create room allocation
    const allocationResult = await client.query(
      format(
        `INSERT INTO %I.room_allocations
                (
                    hosteller_id,
                    room_id,
                    allocation_date,
                    fee_plan,
                    number_of_days,
                    expected_vacating_date,
                    status
                )
                VALUES (
                    $1::INTEGER,
                    $2::INTEGER,
                    COALESCE($3::DATE, CURRENT_DATE),
                    $4::VARCHAR(20),
                    $5::INTEGER,
                    CASE
                        WHEN $4::VARCHAR(20) = 'DAY_WISE'
                        THEN COALESCE($3::DATE, CURRENT_DATE) + $5::INTEGER
                        ELSE NULL
                    END,
                    'ACTIVE'
                )
                RETURNING *`,
        schemaName,
      ),
      [
        Number(hosteller_id),
        Number(room_id),
        allocation_date || null,
        fee_plan,
        fee_plan === "DAY_WISE" ? Number(number_of_days) : null,
      ],
    );

    // Decrease room available capacity
    const updatedRoomResult = await client.query(
      format(
        `UPDATE %I.rooms
                 SET available_capacity = available_capacity - 1,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE room_id = $1
                   AND available_capacity > 0
                 RETURNING room_id, capacity, available_capacity`,
        schemaName,
      ),
      [Number(room_id)],
    );

    if (updatedRoomResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Room capacity is no longer available",
      });
    }

    // Commit transaction
    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Room allocated successfully",
      data: {
        allocation: allocationResult.rows[0],
        room: updatedRoomResult.rows[0],
      },
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Create room allocation error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  } finally {
    if (client) {
      client.release();
    }
  }
};

// GET /room-allocations
export const getAllRoomAllocations = async (req, res) => {
  const schemaName = req.tenant.schema_name;
  try {
    const result = await databasePool.query(
      format(
        `SELECT
                    ra.allocation_id,
                    ra.hosteller_id,
                    h.full_name,
                    h.phone,
                    ra.room_id,
                    r.room_number,
                    r.floor_number,
                    r.building_id,
                    b.building_name,
                    ra.allocation_date,
                    ra.expected_vacating_date,
                    ra.vacating_date,
                    ra.vacating_reason,
                    ra.fee_plan,
                    ra.number_of_days,
                    ra.status,
                    ra.created_at,
                    ra.updated_at
                FROM %I.room_allocations ra
                INNER JOIN %I.hostellers h
                    ON ra.hosteller_id = h.hosteller_id
                INNER JOIN %I.rooms r
                    ON ra.room_id = r.room_id
                INNER JOIN %I.buildings b
                    ON r.building_id = b.building_id
                ORDER BY ra.created_at DESC`,
        schemaName,
        schemaName,
        schemaName,
        schemaName,
      ),
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room allocations retrieved successfully",
      totalRecords: result.rowCount,
      data: result.rows,
    });
  } catch (error) {
    console.error("Get all room allocations error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

// GET /room-allocations/:allocationId
export const getRoomAllocationById = async (req, res) => {
  const allocationId = req.params.allocationId;
  const schemaName = req.tenant.schema_name;

  // Validate allocation ID
  if (!/^[1-9]\d*$/.test(allocationId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid allocation ID",
    });
  }

  try {
    const result = await databasePool.query(
      format(
        `SELECT
                    ra.allocation_id,
                    ra.hosteller_id,
                    h.full_name,
                    h.phone,
                    ra.room_id,
                    r.room_number,
                    r.floor_number,
                    r.building_id,
                    b.building_name,
                    ra.allocation_date,
                    ra.expected_vacating_date,
                    ra.vacating_date,
                    ra.vacating_reason,
                    ra.fee_plan,
                    ra.number_of_days,
                    ra.status,
                    ra.created_at,
                    ra.updated_at
                FROM %I.room_allocations ra
                INNER JOIN %I.hostellers h
                    ON ra.hosteller_id = h.hosteller_id
                INNER JOIN %I.rooms r
                    ON ra.room_id = r.room_id
                INNER JOIN %I.buildings b
                    ON r.building_id = b.building_id
                WHERE ra.allocation_id = $1`,
        schemaName,
        schemaName,
        schemaName,
        schemaName,
      ),
      [Number(allocationId)],
    );

    // Check allocation existence
    if (result.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room allocation not found",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room allocation retrieved successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Get room allocation by ID error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

// PUT /room-allocations/:allocationId
export const updateRoomAllocation = async (req, res) => {
    let client;

    const allocationId = req.params.allocationId;

    const {
        room_id,
        allocation_date,
        fee_plan,
        number_of_days
    } = req.body || {};

    const schemaName = req.tenant.schema_name;

    // Validate allocation ID
    if (!/^[1-9]\d*$/.test(allocationId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid allocation ID"
        });
    }

    // Validate request body
    if (
        room_id === undefined &&
        allocation_date === undefined &&
        fee_plan === undefined &&
        number_of_days === undefined
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    // Validate room ID
    if (
        room_id !== undefined &&
        (!Number.isInteger(Number(room_id)) || Number(room_id) <= 0)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid room ID"
        });
    }

    // Validate fee plan
    if (
        fee_plan !== undefined &&
        !["MONTHLY", "DAY_WISE"].includes(fee_plan)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Fee plan must be MONTHLY or DAY_WISE"
        });
    }

    // Validate number of days
    if (
        number_of_days !== undefined &&
        (
            number_of_days === null ||
            number_of_days === "" ||
            !Number.isInteger(Number(number_of_days)) ||
            Number(number_of_days) <= 0
        )
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Number of days must be a positive integer"
        });
    }

    // Validate allocation date
    if (
        allocation_date !== undefined &&
        (
            typeof allocation_date !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(allocation_date) ||
            Number.isNaN(Date.parse(allocation_date)) ||
            new Date(`${allocation_date}T00:00:00.000Z`)
                .toISOString()
                .slice(0, 10) !== allocation_date
        )
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid allocation date. Use YYYY-MM-DD format"
        });
    }

    try {
        client = await databasePool.connect();

        await client.query("BEGIN");

        // Check allocation existence
        const allocationResult = await client.query(
            format(
                `SELECT *,
                        allocation_date::TEXT AS allocation_date
                 FROM %I.room_allocations
                 WHERE allocation_id = $1::INTEGER
                 FOR UPDATE`,
                schemaName
            ),
            [Number(allocationId)]
        );

        if (allocationResult.rowCount === 0) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Room allocation not found"
            });
        }

        const allocation = allocationResult.rows[0];

        // Only active allocations can be updated
        if (allocation.status !== "ACTIVE") {
            await client.query("ROLLBACK");

            return res.status(409).json({
                success: false,
                statusCode: 409,
                message: "Only active room allocations can be updated"
            });
        }

        const newRoomId =
            room_id !== undefined
                ? Number(room_id)
                : Number(allocation.room_id);

        const newAllocationDate =
            allocation_date !== undefined
                ? allocation_date
                : allocation.allocation_date;

        const newFeePlan =
            fee_plan !== undefined
                ? fee_plan
                : allocation.fee_plan;

        // Determine number of days
        let newNumberOfDays;

        if (newFeePlan === "MONTHLY") {
            newNumberOfDays = null;
        } else if (number_of_days !== undefined) {
            newNumberOfDays = Number(number_of_days);
        } else if (
            allocation.fee_plan === "DAY_WISE" &&
            allocation.number_of_days !== null
        ) {
            newNumberOfDays = Number(allocation.number_of_days);
        } else {
            await client.query("ROLLBACK");

            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Number of days is required for DAY_WISE fee plan"
            });
        }

        // Lock old and new rooms
        const roomIds = [
            ...new Set([Number(allocation.room_id), newRoomId])
        ].sort((a, b) => a - b);

        const roomResult = await client.query(
            format(
                `SELECT room_id, available_capacity
                 FROM %I.rooms
                 WHERE room_id = ANY($1::INTEGER[])
                 ORDER BY room_id
                 FOR UPDATE`,
                schemaName
            ),
            [roomIds]
        );

        if (roomResult.rowCount !== roomIds.length) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Room not found"
            });
        }

        // Update room availability if room is changed
        if (Number(allocation.room_id) !== newRoomId) {
            const newRoom = roomResult.rows.find(
                (room) => Number(room.room_id) === newRoomId
            );

            if (Number(newRoom.available_capacity) <= 0) {
                await client.query("ROLLBACK");

                return res.status(409).json({
                    success: false,
                    statusCode: 409,
                    message: "Selected room has no available capacity"
                });
            }

            // Release old room capacity
            await client.query(
                format(
                    `UPDATE %I.rooms
                     SET available_capacity = available_capacity + 1,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE room_id = $1::INTEGER`,
                    schemaName
                ),
                [Number(allocation.room_id)]
            );

            // Occupy new room capacity
            await client.query(
                format(
                    `UPDATE %I.rooms
                     SET available_capacity = available_capacity - 1,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE room_id = $1::INTEGER`,
                    schemaName
                ),
                [newRoomId]
            );
        }

        // Update allocation and calculate expected vacating date
        const updateResult = await client.query(
            format(
                `UPDATE %I.room_allocations
                 SET room_id = $1::INTEGER,
                     allocation_date = $2::DATE,
                     fee_plan = $3::VARCHAR(20),
                     number_of_days = $4::INTEGER,
                     expected_vacating_date =
                         CASE
                             WHEN $3::VARCHAR(20) = 'DAY_WISE'
                             THEN $2::DATE + $4::INTEGER
                             ELSE NULL
                         END,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE allocation_id = $5::INTEGER
                 RETURNING *`,
                schemaName
            ),
            [
                newRoomId,
                newAllocationDate,
                newFeePlan,
                newNumberOfDays,
                Number(allocationId)
            ]
        );

        await client.query("COMMIT");

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Room allocation updated successfully",
            data: updateResult.rows[0]
        });

    } catch (error) {
        if (client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Update room allocation error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });

    } finally {
        if (client) {
            client.release();
        }
    }
};

// PUT /room-allocations/:allocationId/vacate
export const startVacatingRoom = async (req, res) => {
  const { allocationId } = req.params;

  const { expected_vacating_date, vacating_reason } = req.body || {};

  const schemaName = req.tenant.schema_name;

  // Validate allocation ID
  if (!/^[1-9]\d*$/.test(allocationId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid allocation ID",
    });
  }

  // Validate vacating reason
  if (
    typeof vacating_reason !== "string" ||
    !vacating_reason.trim() ||
    vacating_reason.trim().length > 255
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Vacating reason is required and must not exceed 255 characters",
    });
  }

  // Validate expected vacating date
  if (
    expected_vacating_date !== undefined &&
    expected_vacating_date !== null &&
    (typeof expected_vacating_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expected_vacating_date) ||
      Number.isNaN(Date.parse(expected_vacating_date)) ||
      new Date(`${expected_vacating_date}T00:00:00.000Z`)
        .toISOString()
        .slice(0, 10) !== expected_vacating_date)
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid expected vacating date. Use YYYY-MM-DD format",
    });
  }

  try {
    // Check allocation existence
    const allocationResult = await databasePool.query(
      format(
        `SELECT allocation_id, status, allocation_date
                 FROM %I.room_allocations
                 WHERE allocation_id = $1`,
        schemaName,
      ),
      [Number(allocationId)],
    );

    if (allocationResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room allocation not found",
      });
    }

    const allocation = allocationResult.rows[0];

    // Check allocation status
    if (allocation.status !== "ACTIVE") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Only active allocations can be marked as vacating",
      });
    }

    // Validate expected vacating date
    if (
      expected_vacating_date &&
      expected_vacating_date <
        allocation.allocation_date.toISOString().slice(0, 10)
    ) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Expected vacating date cannot be before allocation date",
      });
    }

    // Update allocation status to VACATING
    const result = await databasePool.query(
      format(
        `UPDATE %I.room_allocations
                 SET status = 'VACATING',
                     expected_vacating_date = $1,
                     vacating_reason = $2,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE allocation_id = $3
                   AND status = 'ACTIVE'
                 RETURNING *`,
        schemaName,
      ),
      [
        expected_vacating_date || null,
        vacating_reason.trim(),
        Number(allocationId),
      ],
    );

    if (result.rowCount === 0) {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Allocation status has already changed",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room allocation marked as vacating successfully",
      data: result.rows[0],
    });
  } catch (error) {
    console.error("Start vacating room error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

// PUT /room-allocations/:allocationId/confirm-vacated
export const confirmVacatedRoom = async (req, res) => {
  let client;

  const { allocationId } = req.params;

  const { vacating_date } = req.body || {};

  const schemaName = req.tenant.schema_name;

  // Validate allocation ID
  if (!/^[1-9]\d*$/.test(allocationId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid allocation ID",
    });
  }

  // Validate vacating date
  if (
    vacating_date !== undefined &&
    (typeof vacating_date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(vacating_date) ||
      Number.isNaN(Date.parse(vacating_date)) ||
      new Date(`${vacating_date}T00:00:00.000Z`).toISOString().slice(0, 10) !==
        vacating_date)
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid vacating date. Use YYYY-MM-DD format",
    });
  }

  try {
    client = await databasePool.connect();

    await client.query("BEGIN");

    // Check allocation existence and lock it
    const allocationResult = await client.query(
      format(
        `SELECT *
                 FROM %I.room_allocations
                 WHERE allocation_id = $1
                 FOR UPDATE`,
        schemaName,
      ),
      [Number(allocationId)],
    );

    if (allocationResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room allocation not found",
      });
    }

    const allocation = allocationResult.rows[0];

    // Check allocation status
    if (allocation.status !== "VACATING") {
      await client.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Only VACATING allocations can be confirmed as VACATED",
      });
    }

    const actualVacatingDate =
      vacating_date || new Date().toISOString().slice(0, 10);

    // Validate vacating date
    const allocationDate =
      allocation.allocation_date instanceof Date
        ? allocation.allocation_date.toISOString().slice(0, 10)
        : String(allocation.allocation_date).slice(0, 10);

    if (actualVacatingDate < allocationDate) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Vacating date cannot be before allocation date",
      });
    }

    // Lock room
    const roomResult = await client.query(
      format(
        `SELECT room_id
                 FROM %I.rooms
                 WHERE room_id = $1
                 FOR UPDATE`,
        schemaName,
      ),
      [allocation.room_id],
    );

    if (roomResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Allocated room not found",
      });
    }

    // Update allocation status
    const updateResult = await client.query(
      format(
        `UPDATE %I.room_allocations
                 SET status = 'VACATED',
                     vacating_date = $1,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE allocation_id = $2
                   AND status = 'VACATING'
                 RETURNING *`,
        schemaName,
      ),
      [actualVacatingDate, Number(allocationId)],
    );

    if (updateResult.rowCount === 0) {
      await client.query("ROLLBACK");

      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Allocation status has already changed",
      });
    }

    // Release room capacity
    await client.query(
      format(
        `UPDATE %I.rooms
                 SET available_capacity = available_capacity + 1,
                     updated_at = CURRENT_TIMESTAMP
                 WHERE room_id = $1`,
        schemaName,
      ),
      [allocation.room_id],
    );

    await client.query("COMMIT");

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Hosteller vacated successfully and room capacity updated",
      data: updateResult.rows[0],
    });
  } catch (error) {
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }

    console.error("Confirm vacated room error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  } finally {
    if (client) {
      client.release();
    }
  }
};
