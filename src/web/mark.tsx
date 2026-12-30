import type { Brand } from "../core/account.ts";

/** The company's logo, or its name when it has none. */
export function Mark({ brand }: { brand: Pick<Brand, "name" | "logo" | "logoDark"> }) {
  const { name, logo, logoDark } = brand;
  if (!logo) return name;
  return (
    <picture>
      {logoDark && <source srcSet={logoDark} media="(prefers-color-scheme: dark)" />}
      <img src={logo} alt={name} />
    </picture>
  );
}
