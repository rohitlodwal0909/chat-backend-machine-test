import request from "supertest";
import { createApp } from "../src/app";

describe("GET /health", () => {
  it("returns a successful, consistently formatted health response", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.text).toMatch(/"success":true/);
    expect(response.text).toMatch(/"message":"Service is healthy"/);
    expect(response.text).toMatch(/"data":\{"status":"ok","timestamp":"[^\"]+"\}/);
  });
});
