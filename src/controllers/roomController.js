import format from "pg-format";
import databasePool from "../config/database.js";

export const createRoom = async (req, res) => {
  const { building_id, room_number, floor_number, capacity, cost } =
    req.body || {};

  if (
    !building_id ||
    !room_number?.trim() ||
    floor_number === undefined ||
    floor_number === null ||
    capacity === undefined ||
    capacity === null ||
    cost === undefined ||
    cost === null
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message:
        "Building ID, room number, floor number, capacity and cost are required",
    });
  }

  if (!Number.isInteger(Number(building_id)) || Number(building_id) < 1) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Valid building ID is required",
    });
  }

  if (!Number.isInteger(Number(floor_number)) || Number(floor_number) < 1) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Floor number must be a positive integer",
    });
  }

  if (!Number.isInteger(Number(capacity)) || Number(capacity) < 1) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Capacity must be a positive integer",
    });
  }

  if (!Number.isFinite(Number(cost)) || Number(cost) <= 0) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Cost must be a valid positive number",
    });
  }

  const schemaName = req.tenant.schema_name;

  try {
    const buildingResult = await databasePool.query(
      format(
        `SELECT building_id, total_floors
         FROM %I.buildings
         WHERE building_id = $1`,
        schemaName,
      ),
      [Number(building_id)],
    );

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: `Building not found`,
      });
    }

    if (Number(floor_number) > buildingResult.rows[0].total_floors) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Floor number exceeds total building floors",
      });
    }

    const roomResult = await databasePool.query(
      format(
        `INSERT INTO %I.rooms
         (building_id, room_number, floor_number, capacity, available_capacity, cost)
         VALUES ($1, $2, $3, $4, $4, $5)
         RETURNING *`,
        schemaName,
      ),
      [
        Number(building_id),
        room_number.trim(),
        Number(floor_number),
        Number(capacity),
        Number(cost),
      ],
    );

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Room created successfully",
      data: roomResult.rows[0],
    });
  } catch (error) {
    console.error("Create room error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Room number already exists in this building",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const getAllRoomsByBuildingId = async (req, res) => {
  const { buildingId } = req.params;
  const schemaName = req.tenant.schema_name;

  if (!/^[1-9]\d*$/.test(buildingId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid building ID",
    });
  }

  try {
    // Check whether building exists
    const buildingResult = await databasePool.query(
      format(
        `SELECT building_id, building_name
                 FROM %I.buildings
                 WHERE building_id = $1`,
        schemaName,
      ),
      [Number(buildingId)],
    );

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Building not found",
      });
    }

    // Get rooms belonging to the building
    const roomResult = await databasePool.query(
      format(
        `SELECT
                    r.room_id,
                    r.building_id,
                    b.building_name,
                    r.room_number,
                    r.floor_number,
                    r.capacity,
                    r.available_capacity,
                    r.cost,
                    r.created_at
                 FROM %I.rooms r
                 INNER JOIN %I.buildings b
                    ON r.building_id = b.building_id
                 WHERE r.building_id = $1
                 ORDER BY r.floor_number ASC,
                          r.room_number ASC`,
        schemaName,
        schemaName,
      ),
      [Number(buildingId)],
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Rooms retrieved successfully",
      data: roomResult.rows,
    });
  } catch (error) {
    console.error("Get rooms by building ID error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const getRoomByBuildingId = async (req, res) => {
  const { buildingId, roomId } = req.params;
  const schemaName = req.tenant.schema_name;

  if (!/^[1-9]\d*$/.test(buildingId) || !/^[1-9]\d*$/.test(roomId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid building ID or room ID",
    });
  }

  try {
    const roomResult = await databasePool.query(
      format(
        `SELECT
                    r.room_id,
                    r.building_id,
                    b.building_name,
                    r.room_number,
                    r.floor_number,
                    r.capacity,
                    r.available_capacity,
                    r.cost,
                    r.created_at
                 FROM %I.rooms r
                 INNER JOIN %I.buildings b
                    ON r.building_id = b.building_id
                 WHERE r.building_id = $1
                   AND r.room_id = $2`,
        schemaName,
        schemaName,
      ),
      [Number(buildingId), Number(roomId)],
    );

    if (roomResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room not found in this building",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room retrieved successfully",
      data: roomResult.rows[0],
    });
  } catch (error) {
    console.error("Get room by building ID error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const updateRoomByBuildingId = async (req, res) => {
  const { buildingId, roomId } = req.params;
  const { room_number, floor_number, capacity, cost } = req.body || {};

  const schemaName = req.tenant.schema_name;

  if (!/^[1-9]\d*$/.test(buildingId) || !/^[1-9]\d*$/.test(roomId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid building ID or room ID",
    });
  }

  // Check if at least one field is provided
  if (
    room_number === undefined &&
    floor_number === undefined &&
    capacity === undefined &&
    cost === undefined
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "At least one field is required to update",
    });
  }

  // Validate room number
  if (room_number !== undefined && !room_number.trim()) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Room number cannot be empty",
    });
  }

  // Validate floor number
  if (
    floor_number !== undefined &&
    (!Number.isInteger(Number(floor_number)) || Number(floor_number) < 1)
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Floor number must be a positive integer",
    });
  }

  // Validate capacity
  if (
    capacity !== undefined &&
    (!Number.isInteger(Number(capacity)) || Number(capacity) < 1)
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Capacity must be a positive integer",
    });
  }

  // Validate cost
  if (
    cost !== undefined &&
    (!Number.isFinite(Number(cost)) || Number(cost) <= 0)
  ) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Cost must be a valid positive number",
    });
  }

  try {
    // Check building existence
    const buildingResult = await databasePool.query(
      format(
        `SELECT building_id, total_floors
                 FROM %I.buildings
                 WHERE building_id = $1`,
        schemaName,
      ),
      [Number(buildingId)],
    );

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Building not found",
      });
    }

    // Check room existence within the building
    const existingRoom = await databasePool.query(
      format(
        `SELECT room_id, room_number, floor_number, capacity, available_capacity, cost
                 FROM %I.rooms
                 WHERE room_id = $1
                   AND building_id = $2`,
        schemaName,
      ),
      [Number(roomId), Number(buildingId)],
    );

    if (existingRoom.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room not found in this building",
      });
    }

    const currentRoom = existingRoom.rows[0];

    // Validate floor against building total floors
    const updatedFloor =
      floor_number !== undefined
        ? Number(floor_number)
        : Number(currentRoom.floor_number);

    if (updatedFloor > Number(buildingResult.rows[0].total_floors)) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Floor number exceeds total building floors",
      });
    }

    // Calculate occupied beds
    const occupiedBeds =
      Number(currentRoom.capacity) - Number(currentRoom.available_capacity);

    // Validate updated capacity
    const updatedCapacity =
      capacity !== undefined ? Number(capacity) : Number(currentRoom.capacity);

    if (updatedCapacity < occupiedBeds) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: `Capacity cannot be less than occupied beds (${occupiedBeds})`,
      });
    }

    // Build dynamic update query
    const fields = [];
    const values = [];
    let index = 1;

    if (room_number !== undefined) {
      fields.push(`room_number = $${index++}`);
      values.push(room_number.trim());
    }

    if (floor_number !== undefined) {
      fields.push(`floor_number = $${index++}`);
      values.push(Number(floor_number));
    }

    if (capacity !== undefined) {
      fields.push(`capacity = $${index++}`);
      values.push(updatedCapacity);

      fields.push(`available_capacity = $${index++}`);
      values.push(updatedCapacity - occupiedBeds);
    }

    if (cost !== undefined) {
      fields.push(`cost = $${index++}`);
      values.push(Number(cost));
    }

    fields.push(`updated_at = clock_timestamp()`);

    values.push(Number(roomId));
    values.push(Number(buildingId));

    const roomResult = await databasePool.query(
      format(
        `UPDATE %I.rooms
         SET ${fields.join(", ")}
         WHERE room_id = $${index++}
           AND building_id = $${index}
         RETURNING *`,
        schemaName,
      ),
      values,
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room updated successfully",
      data: roomResult.rows[0],
    });
  } catch (error) {
    console.error("Update room by building ID error:", error);

    if (error.code === "23505") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Room number already exists in this building",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const deleteRoomByBuildingId = async (req, res) => {
  const { buildingId, roomId } = req.params;
  const schemaName = req.tenant.schema_name;

  if (!/^[1-9]\d*$/.test(buildingId) || !/^[1-9]\d*$/.test(roomId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid building ID or room ID",
    });
  }

  try {
    // Check whether building exists
    const buildingResult = await databasePool.query(
      format(
        `SELECT building_id
                 FROM %I.buildings
                 WHERE building_id = $1`,
        schemaName,
      ),
      [Number(buildingId)],
    );

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Building not found",
      });
    }

    // Check whether room belongs to the building
    const roomResult = await databasePool.query(
      format(
        `SELECT room_id, room_number
                 FROM %I.rooms
                 WHERE room_id = $1
                   AND building_id = $2`,
        schemaName,
      ),
      [Number(roomId), Number(buildingId)],
    );

    if (roomResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Room not found in this building",
      });
    }

    // Delete room
    const deleteResult = await databasePool.query(
      format(
        `DELETE FROM %I.rooms
                 WHERE room_id = $1
                   AND building_id = $2
                 RETURNING *`,
        schemaName,
      ),
      [Number(roomId), Number(buildingId)],
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Room deleted successfully",
      data: deleteResult.rows[0],
    });
  } catch (error) {
    console.error("Delete room by building ID error:", error);

    if (error.code === "23503") {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message:
          "Room cannot be deleted because it is referenced by other records",
      });
    }

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};
