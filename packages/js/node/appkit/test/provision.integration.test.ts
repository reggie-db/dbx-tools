import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createLakebasePool, type LakebasePool } from "@databricks/appkit";
import { parseAddress } from "@dbx-tools/lakebase";
import { quotePostgresIdentifier } from "@dbx-tools/postgres";
import { APPKIT_STORAGE_SCHEMA, prepareLakebaseSchema } from "../index.ts";

const adminUrl = process.env.DBX_TOOLS_TEST_POSTGRES_URL;
type Pool = ReturnType<typeof createLakebasePool>;
type PoolClient = Awaited<ReturnType<LakebasePool["connect"]>>;

function testPool(connectionString: string): Pool {
  return createLakebasePool({
    ...parseAddress(connectionString),
    password: decodeURIComponent(new URL(connectionString).password),
    sslMode: "disable",
    max: 1,
  });
}

test.skipIf(!adminUrl)(
  "dedicated storage grants follow AppKit writers across owner and service-principal launches",
  async () => {
    const admin = testPool(adminUrl!);
    const name = `appkit_schema_${randomBytes(8).toString("hex")}`;
    const roles = {
      owner: `${name}_owner`,
      service: `${name}_service`,
      reader: `${name}_reader`,
    };
    const schema = "plugin_storage";
    const password = randomBytes(32).toString("hex");
    const target = new URL(adminUrl!);
    target.pathname = `/${name}`;
    let database: Pool | undefined;
    const pools: Pool[] = [];
    const connections = new Set<PoolClient>();
    const track = (pool: Pool) => {
      pool.on("connect", (client) => {
        connections.add(client);
        client.once("end", () => connections.delete(client));
      });
      return pool;
    };
    try {
      for (const role of Object.values(roles)) {
        await admin.query(
          `CREATE ROLE ${quotePostgresIdentifier(role)} LOGIN PASSWORD '${password}'`,
        );
      }
      await admin.query(`CREATE DATABASE ${quotePostgresIdentifier(name)}`);
      database = track(testPool(target.toString()));
      await database.query(
        `GRANT CREATE ON DATABASE ${quotePostgresIdentifier(name)} TO ${quotePostgresIdentifier(roles.owner)}`,
      );
      await database.query(
        `CREATE SCHEMA ${quotePostgresIdentifier(APPKIT_STORAGE_SCHEMA)} AUTHORIZATION ${quotePostgresIdentifier(roles.owner)}`,
      );
      await database.query(
        `GRANT USAGE, CREATE ON SCHEMA ${quotePostgresIdentifier(APPKIT_STORAGE_SCHEMA)} TO ${quotePostgresIdentifier(roles.service)}`,
      );
      await database.query(
        `GRANT USAGE ON SCHEMA ${quotePostgresIdentifier(APPKIT_STORAGE_SCHEMA)} TO ${quotePostgresIdentifier(roles.reader)}`,
      );
      // PUBLIC's read access to reference storage must never become write access.
      await database.query(
        `GRANT USAGE ON SCHEMA ${quotePostgresIdentifier(APPKIT_STORAGE_SCHEMA)} TO PUBLIC`,
      );
      const connect = (user: string) => {
        const url = new URL(target);
        url.username = user;
        url.password = password;
        const pool = track(testPool(url.toString()));
        pools.push(pool);
        return pool;
      };
      const owner = connect(roles.owner);
      const service = connect(roles.service);
      const reader = connect(roles.reader);

      await prepareLakebaseSchema(owner, { schema });
      await owner.query(
        `CREATE TABLE ${schema}.owner_data (id TEXT PRIMARY KEY, position BIGINT GENERATED ALWAYS AS IDENTITY)`,
      );
      await owner.query(`INSERT INTO ${schema}.owner_data VALUES ('from owner')`);
      // The service principal has no database CREATE privilege. Existing schema
      // reuse and inherited default grants must still let it read and create.
      await prepareLakebaseSchema(service, { schema });
      expect((await service.query(`SELECT id FROM ${schema}.owner_data`)).rows).toEqual([
        { id: "from owner" },
      ]);
      await service.query(
        `CREATE TABLE ${schema}.service_data (id TEXT PRIMARY KEY, position BIGINT GENERATED ALWAYS AS IDENTITY)`,
      );
      await service.query(`INSERT INTO ${schema}.service_data VALUES ('from service')`);
      await prepareLakebaseSchema(owner, { schema });
      expect((await owner.query(`SELECT id FROM ${schema}.service_data`)).rows).toEqual([
        { id: "from service" },
      ]);
      await service.query(`INSERT INTO ${schema}.owner_data (id) VALUES ('service write')`);
      await owner.query(`INSERT INTO ${schema}.service_data (id) VALUES ('owner write')`);
      await Promise.all([
        prepareLakebaseSchema(owner, { schema }),
        prepareLakebaseSchema(service, { schema }),
      ]);
      await owner.query("CREATE SCHEMA alternate_access");
      await owner.query(
        `GRANT USAGE, CREATE ON SCHEMA alternate_access TO ${quotePostgresIdentifier(roles.service)}`,
      );
      await prepareLakebaseSchema(owner, {
        schema: "alternate_storage",
        accessSchema: "alternate_access",
      });
      expect(
        (
          await service.query(
            "SELECT has_schema_privilege(current_user, 'alternate_storage', 'CREATE') AS create",
          )
        ).rows,
      ).toEqual([{ create: true }]);
      expect(
        (
          await database.query(
            "SELECT has_schema_privilege($1, $2, 'USAGE') AS usage, has_schema_privilege($1, $2, 'CREATE') AS create",
            [roles.reader, schema],
          )
        ).rows,
      ).toEqual([{ usage: false, create: false }]);
      await expect(reader.query(`SELECT * FROM ${schema}.owner_data`)).rejects.toThrow();
      await expect(prepareLakebaseSchema(reader, { schema: "forbidden" })).rejects.toThrow(
        "Application storage schema is missing or does not authorize this writer.",
      );
      expect(
        (await database.query("SELECT 1 FROM pg_namespace WHERE nspname = 'forbidden'")).rowCount,
      ).toBe(0);

      // A stale schema without delegation must fail atomically, not be handed
      // to the consumer as a partly configured database.
      await database.query("CREATE SCHEMA stale_storage");
      await expect(prepareLakebaseSchema(owner, { schema: "stale_storage" })).rejects.toThrow();
      expect(
        (
          await database.query(
            "SELECT has_schema_privilege($1, 'stale_storage', 'CREATE') AS create",
            [roles.service],
          )
        ).rows,
      ).toEqual([{ create: false }]);
      for (const invalid of ["bad.name", APPKIT_STORAGE_SCHEMA, "public", "pg_catalog"]) {
        await expect(prepareLakebaseSchema(owner, { schema: invalid })).rejects.toThrow();
      }
    } finally {
      // pg.Pool.end can finish before physical sockets emit end. Wait for the
      // actual close events before dropping this test's database.
      const disconnected = [...connections].map((client) => once(client, "end"));
      await Promise.all([...pools.map((pool) => pool.end()), database?.end(), ...disconnected]);
      await admin.query(`DROP DATABASE IF EXISTS ${quotePostgresIdentifier(name)}`);
      for (const role of Object.values(roles)) {
        await admin.query(`DROP ROLE IF EXISTS ${quotePostgresIdentifier(role)}`);
      }
      await admin.end();
    }
  },
);
