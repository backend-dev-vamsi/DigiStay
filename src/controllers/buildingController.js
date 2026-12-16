import format from "pg-format";
import databasePool from "../config/database.js";

export const createBuilding = async (req, res) => {
  const { building_name, total_floors } = req.body || {};
  if (!building_name?.trim() || !total_floors) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Building name and total floors are required",
    });
  }

  if (!Number.isInteger(Number(total_floors)) || Number(total_floors) < 1) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Total floors must be a positive integer",
    });
  }
  const schemaName = req.tenant.schema_name;

  try {

    const existingBuilding = await databasePool.query(
      format(
        `SELECT building_id
        FROM %I.buildings
        WHERE LOWER(building_name) = LOWER($1)`,
        schemaName
      ),
      [building_name.trim()]
    );

    if (existingBuilding.rowCount > 0) {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Building name already exists",
      });
    }

    const buildingResult = await databasePool.query(
      format(
        `INSERT INTO %I.buildings
         (building_name, total_floors)
         VALUES ($1, $2)
         RETURNING *`,
        schemaName
      ),
      [building_name, total_floors]
    );

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Building created successfully",
      data: buildingResult.rows[0],
    });
  } catch (error) {
    console.error("Create building error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

export const getBuildings = async (req, res) => {
  const schemaName = req.tenant.schema_name;
  const includeRooms = req.query.include_rooms === "true";

  try {
    let query;

    if (includeRooms) {
      query = format(
        `SELECT
           b.building_id,
           b.building_name,
           b.total_floors,
           b.status,
           b.created_at,
           COALESCE(
             json_agg(r.*) FILTER (WHERE r.room_id IS NOT NULL),
             '[]'
           ) AS rooms
         FROM %I.buildings b
         LEFT JOIN %I.rooms r
           ON b.building_id = r.building_id
         GROUP BY b.building_id
         ORDER BY b.building_id`,
        schemaName,
        schemaName
      );
    } else {
      query = format(
        `SELECT
           building_id,
           building_name,
           total_floors,
           status,
           created_at
         FROM %I.buildings
         ORDER BY building_id`,
        schemaName
      );
    }

    const buildingResult = await databasePool.query(query);

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Buildings retrieved successfully",
      data: buildingResult.rows,
    });
  } catch (error) {
    console.error("Get buildings error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};

// GET /buildings/:buildingId
export const getBuildingById = async (req, res) => {
  const { buildingId } = req.params;
  const schemaName = req.tenant.schema_name;
  const includeRooms = req.query.include_rooms === "true";

  if (!/^[1-9]\d*$/.test(buildingId)) {
    return res.status(400).json({
      success: false,
      statusCode: 400,
      message: "Invalid building ID",
    });
  }

  try {
    let query;

    if (includeRooms) {
      query = format(
        `SELECT
           b.building_id,
           b.building_name,
           b.total_floors,
           b.status,
           b.created_at,
           COALESCE(
             json_agg(r.*) FILTER (WHERE r.room_id IS NOT NULL),
             '[]'
           ) AS rooms
         FROM %I.buildings b
         LEFT JOIN %I.rooms r
           ON b.building_id = r.building_id
         WHERE b.building_id = $1
         GROUP BY b.building_id`,
        schemaName,
        schemaName
      );
    } else {
      query = format(
        `SELECT
           building_id,
           building_name,
           total_floors,
           status,
           created_at
         FROM %I.buildings
         WHERE building_id = $1`,
        schemaName
      );
    }

    const buildingResult = await databasePool.query(query, [
      Number(buildingId),
    ]);

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Building not found",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Building retrieved successfully",
      data: buildingResult.rows[0],
    });
  } catch (error) {
    console.error("Get building by ID error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};


// PUT /buildings/:buildingId
export const updateBuilding = async (req, res) => {
    const { buildingId } = req.params;
    const { building_name, total_floors } = req.body || {};
    const schemaName = req.tenant.schema_name;

    if (!/^[1-9]\d*$/.test(buildingId)) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Invalid building ID"
        });
    }

    // Check whether at least one field is provided
    if (building_name === undefined && total_floors === undefined) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "At least one field is required to update"
        });
    }

    // Validate building name if provided
    if (
        building_name !== undefined &&
        (typeof building_name !== "string" || !building_name.trim())
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Building name cannot be empty"
        });
    }

    // Validate total floors if provided
    if (
        total_floors !== undefined &&
        (!Number.isInteger(Number(total_floors)) ||
            Number(total_floors) < 1)
    ) {
        return res.status(400).json({
            success: false,
            statusCode: 400,
            message: "Total floors must be a positive integer"
        });
    }

    try {
        // Check building existence
        const buildingExists = await databasePool.query(
            format(
                `SELECT building_id, building_name, total_floors
                 FROM %I.buildings
                 WHERE building_id = $1`,
                schemaName
            ),
            [Number(buildingId)]
        );

        if (buildingExists.rowCount === 0) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Building not found"
            });
        }

        // Check duplicate building name if provided
        if (building_name !== undefined) {
            const duplicateBuilding = await databasePool.query(
                format(
                    `SELECT building_id
                     FROM %I.buildings
                     WHERE LOWER(building_name) = LOWER($1)
                       AND building_id <> $2`,
                    schemaName
                ),
                [building_name.trim(), Number(buildingId)]
            );

            if (duplicateBuilding.rowCount > 0) {
                return res.status(409).json({
                    success: false,
                    statusCode: 409,
                    message: "Building name already exists"
                });
            }
        }

        // Validate floors against existing rooms
        if (total_floors !== undefined) {
            const roomsResult = await databasePool.query(
                format(
                    `SELECT MAX(floor_number) AS highest_floor
                     FROM %I.rooms
                     WHERE building_id = $1`,
                    schemaName
                ),
                [Number(buildingId)]
            );

            const highestFloor = roomsResult.rows[0].highest_floor;

            if (
                highestFloor !== null &&
                Number(total_floors) < Number(highestFloor)
            ) {
                return res.status(400).json({
                    success: false,
                    statusCode: 400,
                    message: "Total floors cannot be less than the highest floor containing rooms"
                });
            }
        }

        // Build dynamic update query
        const fields = [];
        const values = [];
        let index = 1;

        if (building_name !== undefined) {
            fields.push(`building_name = $${index++}`);
            values.push(building_name.trim());
        }

        if (total_floors !== undefined) {
            fields.push(`total_floors = $${index++}`);
            values.push(Number(total_floors));
        }

        // Update actual execution time
        fields.push(`updated_at = clock_timestamp()`);

        values.push(Number(buildingId));

        const buildingResult = await databasePool.query(
            format(
                `UPDATE %I.buildings
                 SET ${fields.join(", ")}
                 WHERE building_id = $${index}
                 RETURNING *`,
                schemaName
            ),
            values
        );

        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Building updated successfully",
            data: buildingResult.rows[0]
        });

    } catch (error) {
        console.error("Update building error:", error);

        return res.status(500).json({
            success: false,
            statusCode: 500,
            message: "Internal server error"
        });
    }
};


// DELETE /buildings/:buildingId
export const deleteBuilding = async (req, res) => {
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
    const buildingResult = await databasePool.query(
      format(
        `SELECT building_id
         FROM %I.buildings
         WHERE building_id = $1`,
        schemaName
      ),
      [Number(buildingId)]
    );

    if (buildingResult.rowCount === 0) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Building not found",
      });
    }

    const roomResult = await databasePool.query(
      format(
        `SELECT room_id
         FROM %I.rooms
         WHERE building_id = $1
         LIMIT 1`,
        schemaName
      ),
      [Number(buildingId)]
    );

    if (roomResult.rowCount > 0) {
      return res.status(409).json({
        success: false,
        statusCode: 409,
        message: "Building cannot be deleted because it has rooms",
      });
    }

    const deletedBuilding = await databasePool.query(
      format(
        `DELETE FROM %I.buildings
         WHERE building_id = $1
         RETURNING *`,
        schemaName
      ),
      [Number(buildingId)]
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Building deleted successfully",
      data: deletedBuilding.rows[0],
    });
  } catch (error) {
    console.error("Delete building error:", error);

    return res.status(500).json({
      success: false,
      statusCode: 500,
      message: "Internal server error",
    });
  }
};



