import { Ajv2020 } from "ajv/dist/2020.js";

/** Throws unless a mirror file has the expected version and fits its published schema. */
export function checkPublishedData(
  name: string,
  value: unknown,
  schema: unknown,
  expectedVersion: number,
): void {
  if (!value) throw Error(name + " is missing");
  const { version } = value as { version?: unknown };
  if (version !== expectedVersion)
    throw Error(`${name} has version ${version}, expected ${expectedVersion}`);
  if (!schema) throw Error("The schema for " + name + " is missing");
  const validate = new Ajv2020().compile(schema as object);
  if (!validate(value))
    throw Error(
      "Invalid " + name + ": " + JSON.stringify(validate.errors).slice(0, 500),
    );
}
