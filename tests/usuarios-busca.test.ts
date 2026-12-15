// tests/usuarios-busca.test.ts — lista de usuários: busca sem diferenciar maiúsculas + filtro por unidade
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next-auth", async (orig) => {
  const real = await orig<typeof import("next-auth")>();
  const { sessionMock } = await import("./helpers");
  return { ...real, getServerSession: async () => sessionMock.current };
});

import { db, schema } from "@/server/db";
import { GET as listUsers } from "@/app/api/usuarios/route";
import { createWorld, destroyWorld, loginAs, type World } from "./helpers";

type Row = {
  id: number;
  name: string;
  email: string;
  role: string;
  units: { id: number; code: string; name: string; isPrimary: boolean }[];
};

async function list(params: Record<string, string>) {
  const url = new URL("http://localhost/api/usuarios");
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await listUsers(new Request(url));
  return { status: res.status, body: (await res.json()) as { data: Row[]; pagination: { total: number } } };
}

let w: World;

beforeAll(async () => {
  w = await createWorld();
  // a loja também atende a "outra" unidade, como secundária
  await db.insert(schema.userUnits).values({ userId: w.store.id, unitId: w.otherUnit.id, isPrimary: false });
});

afterAll(async () => {
  await destroyWorld(w);
});

describe("GET /api/usuarios — busca", () => {
  it("só admin pode listar", async () => {
    loginAs(w.store.id, "store");
    const r = await list({ q: w.tag });
    expect(r.status).toBe(403);
  });

  it("busca por parte do e-mail, sem diferenciar maiúsculas", async () => {
    loginAs(w.admin.id, "admin");
    const lower = await list({ q: w.tag.toLowerCase(), pageSize: "100" });
    const upper = await list({ q: w.tag.toUpperCase(), pageSize: "100" });
    // admin, store, warehouse e outsider da fixture
    expect(lower.body.pagination.total).toBe(4);
    expect(upper.body.pagination.total).toBe(4);
  });

  it("busca por parte do nome, sem diferenciar maiúsculas", async () => {
    loginAs(w.admin.id, "admin");
    // nomes da fixture: "vitest store", "vitest warehouse"... — combinado com a tag do e-mail para isolar
    const r = await list({ q: "VITEST STORE", pageSize: "100" });
    expect(r.body.data.some((u) => u.id === w.store.id)).toBe(true);
  });

  it("% e _ digitados valem como texto, não como curinga", async () => {
    loginAs(w.admin.id, "admin");
    const pct = await list({ q: "%" });
    const under = await list({ q: "_" });
    expect(pct.body.pagination.total).toBe(0);
    // "_" não pode casar com qualquer caractere: só e-mails/nomes que tenham "_" de verdade
    expect(under.body.data.some((u) => u.id === w.admin.id)).toBe(false);
  });
});

describe("GET /api/usuarios — filtro por unidade", () => {
  it("unitId filtra só os vinculados àquela unidade", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ unitId: String(w.unit.id), pageSize: "100" });
    const ids = r.body.data.map((u) => u.id).sort();
    expect(ids).toEqual([w.store.id, w.warehouse.id].sort());
  });

  it("unidade secundária também conta", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ unitId: String(w.otherUnit.id), pageSize: "100" });
    expect(r.body.data.map((u) => u.id)).toEqual([w.store.id]);
  });

  it("unitId=none traz só quem não tem nenhuma unidade", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ unitId: "none", q: w.tag, pageSize: "100" });
    const ids = r.body.data.map((u) => u.id).sort();
    expect(ids).toEqual([w.admin.id, w.outsider.id].sort());
    expect(r.body.data.every((u) => u.units.length === 0)).toBe(true);
  });

  it("combina unidade + papel + busca", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ unitId: String(w.unit.id), role: "store", q: w.tag });
    expect(r.body.data.map((u) => u.id)).toEqual([w.store.id]);

    const none = await list({ unitId: String(w.unit.id), role: "admin", q: w.tag });
    expect(none.body.data).toEqual([]);
  });

  it("unitId inválido dá 400", async () => {
    loginAs(w.admin.id, "admin");
    expect((await list({ unitId: "abc" })).status).toBe(400);
    expect((await list({ unitId: "-3" })).status).toBe(400);
    expect((await list({ unitId: "1; drop table users" })).status).toBe(400);
  });
});

describe("GET /api/usuarios — unidades de cada usuário", () => {
  it("devolve as unidades vinculadas, a principal primeiro", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ q: w.tag, role: "store" });
    const store = r.body.data.find((u) => u.id === w.store.id)!;
    expect(store.units.map((u) => u.id)).toEqual([w.unit.id, w.otherUnit.id]);
    expect(store.units[0].isPrimary).toBe(true);
    expect(store.units[1].isPrimary).toBe(false);
    expect(store.units[0].code).toBe(w.unit.code);
  });

  it("usuário sem vínculo volta com lista vazia", async () => {
    loginAs(w.admin.id, "admin");
    const r = await list({ q: w.tag, role: "admin" });
    expect(r.body.data.find((u) => u.id === w.admin.id)!.units).toEqual([]);
  });
});
