import { parseExample } from "./config-inventory";

const root = new URL("../", import.meta.url);

export const generateConfigurationReference = async () => {
  const example = parseExample(await Bun.file(new URL(".env.example", root)).text());
  const rows = [...example].map(([name, value]) =>
    `| \`${name}\` | ${value === "" ? "Required when its feature is enabled, or optional." : `Default/example: \`${value.replaceAll("|", "\\|")}\``} |`,
  );
  return [
    "# Configuration reference",
    "",
    "This table is generated from `.env.example`. Comments in that file define units, accepted values, and conditional requirements.",
    "",
    "| Variable | Contract |",
    "| --- | --- |",
    ...rows,
    "",
  ].join("\n");
};

if (import.meta.main) {
  await Bun.write(new URL("docs/configuration.md", root), await generateConfigurationReference());
}
