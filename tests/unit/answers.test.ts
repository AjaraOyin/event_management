import { describe, expect, it } from "vitest";
import { answersSchema, compactAnswers, emailDomainAllowed, type Question } from "@/features/registration/answers";

const q = (id: string, type: Question["type"], required = false, options: string[] = []): Question => ({ id, label: id, type, required, options });

const schema = answersSchema([
  q("name2", "short_text", true),
  q("bio", "long_text"),
  q("size", "single_choice", true, ["S", "M", "L"]),
  q("topics", "multiple_choice", false, ["AI", "Web", "IoT"]),
  q("rules", "checkbox", true),
  q("age", "number"),
]);

describe("custom question answers", () => {
  it("accepts valid answers and drops unknown keys", () => {
    const r = schema.parse({ name2: " Ana ", size: "M", topics: ["AI", "AI", "Web"], rules: true, age: "21", hacker: "<x>" });
    expect(r).toEqual({ name2: "Ana", size: "M", topics: ["AI", "Web"], rules: true, age: 21 });
  });
  it("enforces required answers", () => {
    expect(schema.safeParse({ size: "M", rules: true }).success).toBe(false); // missing name2
    expect(schema.safeParse({ name2: "A", size: "M", rules: false }).success).toBe(false); // required checkbox unticked
  });
  it("rejects options that weren't offered", () => {
    expect(schema.safeParse({ name2: "A", size: "XXL", rules: true }).success).toBe(false);
    expect(schema.safeParse({ name2: "A", size: "S", rules: true, topics: ["Blockchain"] }).success).toBe(false);
  });
  it("treats empty optional answers as absent", () => {
    const r = schema.parse({ name2: "A", size: "S", rules: true, bio: "", age: "" });
    expect(compactAnswers(r)).toEqual({ name2: "A", size: "S", rules: true });
  });
  it("caps text length", () => {
    expect(schema.safeParse({ name2: "x".repeat(501), size: "S", rules: true }).success).toBe(false);
  });
});

describe("email domain restriction", () => {
  it.each([
    ["ana@andrew.cmu.edu", ["andrew.cmu.edu"], true],
    ["ana@cs.andrew.cmu.edu", ["andrew.cmu.edu"], true],
    ["ana@evilandrew.cmu.edu", ["andrew.cmu.edu"], false],
    ["ana@gmail.com", ["andrew.cmu.edu", "cmu.edu"], false],
    ["ana@gmail.com", [], true],
  ])("%s with %j -> %s", (email, domains, ok) => expect(emailDomainAllowed(email, domains)).toBe(ok));
});
