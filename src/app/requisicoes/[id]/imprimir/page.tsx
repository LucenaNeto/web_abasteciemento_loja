// src/app/requisicoes/[id]/imprimir/page.tsx
// Impressão da requisição: ?formato=a4 (padrão) ou ?formato=termica (bobina).
// Térmica: largura do papel, margem lateral e tamanho da letra são ajustáveis (salvos neste computador);
// ?teste=1 imprime uma régua para descobrir a largura que a impressora realmente imprime.
"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";

type Item = {
  id: number;
  requestedQty: number;
  deliveredQty: number;
  status: string;
  statusNote?: string | null;
  productSku: string | null;
  productName: string | null;
  productUnit: string | null;
};

type Detail = {
  id: number;
  status: string;
  criticality: "cashier" | "service" | "restock";
  note: string | null;
  createdAt: string;
  unit?: { code: string; name: string } | null;
  createdBy?: { name: string } | null;
  assignedTo?: { name: string } | null;
  items: Item[];
};

const STATUS: Record<string, string> = {
  pending: "Pendente",
  in_progress: "Em progresso",
  completed: "Concluída",
  cancelled: "Cancelada",
};
const CRIT: Record<string, string> = {
  cashier: "Caixa (urgente)",
  service: "Atendimento",
  restock: "Reposição",
};
const ITEM_STATUS: Record<string, string> = {
  unavailable: "SEM ESTOQUE",
  cancelled: "CANCELADO",
};

function fmtDate(iso: string) {
  // created_at é gravado em UTC (sem fuso): acrescenta Z para converter ao horário local
  const d = new Date(iso.endsWith("Z") ? iso : iso + "Z");
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/* ---------------- opções da impressão térmica ---------------- */
type FontSize = "p" | "n" | "g";
type TermOpts = { paper: number; margin: number; font: FontSize };

const DEFAULT_OPTS: TermOpts = { paper: 80, margin: 4, font: "n" };
const OPTS_KEY = "impressao:termica:v1";
const PAPER_PRESETS = [58, 76, 80];
const FONT_PX: Record<FontSize, number> = { p: 9, n: 11, g: 13 };
const MIN_PAPER = 40;
const MAX_PAPER = 120;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function sanitizeOpts(o: Partial<TermOpts> | null | undefined): TermOpts {
  const paper = Number(o?.paper);
  const margin = Number(o?.margin);
  const font = o?.font === "p" || o?.font === "g" ? o.font : "n";
  return {
    paper: Number.isFinite(paper) ? clamp(Math.round(paper), MIN_PAPER, MAX_PAPER) : DEFAULT_OPTS.paper,
    margin: Number.isFinite(margin) ? clamp(Math.round(margin * 2) / 2, 0, 15) : DEFAULT_OPTS.margin,
    font,
  };
}

export default function ImprimirRequisicaoPage() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const formato = search.get("formato") === "termica" ? "termica" : "a4";
  const teste = search.get("teste") === "1";

  // opções da térmica: lidas do navegador (cada computador/impressora tem a sua)
  const [opts, setOpts] = useState<TermOpts>(DEFAULT_OPTS);
  const [paperCustom, setPaperCustom] = useState(false);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(OPTS_KEY);
      if (raw) {
        const o = sanitizeOpts(JSON.parse(raw));
        setOpts(o);
        setPaperCustom(!PAPER_PRESETS.includes(o.paper));
      }
    } catch {
      /* sem armazenamento: usa o padrão */
    }
  }, []);
  function updateOpts(patch: Partial<TermOpts>) {
    setOpts((prev) => {
      const next = sanitizeOpts({ ...prev, ...patch });
      try {
        window.localStorage.setItem(OPTS_KEY, JSON.stringify(next));
      } catch {
        /* ignora */
      }
      return next;
    });
  }

  const [data, setData] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/requisicoes/${params.id}`, { cache: "no-store" });
        const j = await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.error || `Falha (HTTP ${r.status})`);
        if (alive) setData(j.data);
      } catch (e) {
        if (alive) setErr(String((e as Error)?.message ?? e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.id]);

  const totalQty = data?.items.reduce((s, i) => s + i.requestedQty, 0) ?? 0;

  return (
    <div className="print-root min-h-screen bg-gray-100 print:bg-white">
      {/* tamanho da página conforme o formato escolhido */}
      <style>{
        formato === "termica"
          ? `@media print { @page { size: ${opts.paper}mm auto; margin: 0; } html, body { background: #fff !important; margin: 0 !important; } }`
          : "@media print { @page { size: A4; margin: 12mm; } html, body { background: #fff !important; } }"
      }</style>

      {/* barra de controle (não sai na impressão) */}
      <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-2 p-3 print:hidden">
        <Link href={`/requisicoes/${params.id}`} className="text-sm underline">
          ← Voltar
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href={`/requisicoes/${params.id}/imprimir?formato=a4`}
            className={`rounded-lg border px-3 py-1.5 text-sm ${formato === "a4" ? "border-brand-800 bg-brand-800 text-white" : "bg-white hover:bg-gray-50"}`}
          >
            A4
          </Link>
          <Link
            href={`/requisicoes/${params.id}/imprimir?formato=termica`}
            className={`rounded-lg border px-3 py-1.5 text-sm ${formato === "termica" ? "border-brand-800 bg-brand-800 text-white" : "bg-white hover:bg-gray-50"}`}
          >
            Térmica
          </Link>
          <button
            onClick={() => window.print()}
            disabled={!data && !teste}
            className="rounded-lg bg-brand-800 px-4 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            Imprimir
          </button>
        </div>
      </div>

      {formato === "termica" && (
        <div className="mx-auto mb-3 max-w-[210mm] rounded-xl border border-gray-200 bg-white p-3 text-sm print:hidden">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-gray-600">Largura do papel</span>
              <select
                className="mt-1 rounded-lg border px-2 py-1.5"
                value={paperCustom ? "custom" : String(opts.paper)}
                onChange={(e) => {
                  if (e.target.value === "custom") {
                    setPaperCustom(true);
                  } else {
                    setPaperCustom(false);
                    updateOpts({ paper: Number(e.target.value) });
                  }
                }}
              >
                {PAPER_PRESETS.map((w) => (
                  <option key={w} value={w}>
                    {w} mm
                  </option>
                ))}
                <option value="custom">Outra largura…</option>
              </select>
            </label>
            {paperCustom && (
              <label className="block">
                <span className="block text-xs font-medium text-gray-600">Largura (mm)</span>
                <input
                  type="number"
                  min={MIN_PAPER}
                  max={MAX_PAPER}
                  className="mt-1 w-24 rounded-lg border px-2 py-1.5"
                  value={opts.paper}
                  onChange={(e) => updateOpts({ paper: Number(e.target.value) })}
                />
              </label>
            )}
            <label className="block">
              <span className="block text-xs font-medium text-gray-600">Margem lateral (mm)</span>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                className="mt-1 w-24 rounded-lg border px-2 py-1.5"
                value={opts.margin}
                onChange={(e) => updateOpts({ margin: Number(e.target.value) })}
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-gray-600">Letra</span>
              <select
                className="mt-1 rounded-lg border px-2 py-1.5"
                value={opts.font}
                onChange={(e) => updateOpts({ font: e.target.value as FontSize })}
              >
                <option value="p">Pequena</option>
                <option value="n">Normal</option>
                <option value="g">Grande</option>
              </select>
            </label>
            <Link
              href={`/requisicoes/${params.id}/imprimir?formato=termica${teste ? "" : "&teste=1"}`}
              className="rounded-lg border bg-white px-3 py-1.5 hover:bg-gray-50"
            >
              {teste ? "Voltar à requisição" : "Teste de régua"}
            </Link>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            Saindo cortado? Use <b>Teste de régua</b>: imprima e veja o primeiro e o último número que saíram inteiros.
            Se faltar texto na esquerda ou na direita, aumente a margem ou escolha uma largura menor. As escolhas ficam
            salvas neste computador.
          </p>
        </div>
      )}

      {formato === "termica" && teste ? (
        <Regua opts={opts} />
      ) : err ? (
        <div className="mx-auto max-w-[210mm] rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{err}</div>
      ) : !data ? (
        <div className="mx-auto max-w-[210mm] p-6 text-gray-500">Carregando…</div>
      ) : formato === "termica" ? (
        <Termica data={data} totalQty={totalQty} opts={opts} />
      ) : (
        <A4 data={data} totalQty={totalQty} />
      )}
    </div>
  );
}

/* ---------------- A4 ---------------- */
function A4({ data, totalQty }: { data: Detail; totalQty: number }) {
  return (
    <article className="mx-auto w-[210mm] max-w-full bg-white p-[12mm] text-[11pt] text-black shadow print:w-auto print:p-0 print:shadow-none">
      <header className="flex items-center gap-4 border-b-2 border-black pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-grupo.png" alt="Grupo Ana Sobral" className="h-16 w-16 object-contain" />
        <div className="flex-1">
          <div className="text-xl font-bold">Grupo Ana Sobral</div>
          <div className="text-sm">Requisição de Reposição de Estoque</div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold">Nº {data.id}</div>
          <div className="text-xs">{fmtDate(data.createdAt)}</div>
        </div>
      </header>

      <section className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
        <div>
          <b>Unidade:</b> {data.unit ? `${data.unit.code} — ${data.unit.name}` : "-"}
        </div>
        <div>
          <b>Solicitante:</b> {data.createdBy?.name ?? "-"}
        </div>
        <div>
          <b>Prioridade:</b> {CRIT[data.criticality] ?? data.criticality}
        </div>
        <div>
          <b>Situação:</b> {STATUS[data.status] ?? data.status}
        </div>
        {data.assignedTo?.name ? (
          <div>
            <b>Separador:</b> {data.assignedTo.name}
          </div>
        ) : null}
        {data.note ? (
          <div className="col-span-2">
            <b>Observação:</b> {data.note}
          </div>
        ) : null}
      </section>

      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr className="bg-gray-200 text-left print:bg-gray-200">
            <th className="border border-black px-2 py-1.5 w-8">#</th>
            <th className="border border-black px-2 py-1.5 w-32">Código (SKU)</th>
            <th className="border border-black px-2 py-1.5">Produto</th>
            <th className="border border-black px-2 py-1.5 w-12 text-center">Un.</th>
            <th className="border border-black px-2 py-1.5 w-20 text-right">Solicitado</th>
            <th className="border border-black px-2 py-1.5 w-24 text-center">Separado</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((it, i) => (
            <tr key={it.id} className="break-inside-avoid">
              <td className="border border-black px-2 py-1.5">{i + 1}</td>
              <td className="border border-black px-2 py-1.5 font-mono">{it.productSku ?? "-"}</td>
              <td className="border border-black px-2 py-1.5">
                {it.productName ?? "-"}
                {ITEM_STATUS[it.status] ? (
                  <div className="text-xs font-bold">
                    {ITEM_STATUS[it.status]}
                    {it.statusNote ? ` — ${it.statusNote}` : ""}
                  </div>
                ) : null}
              </td>
              <td className="border border-black px-2 py-1.5 text-center">{it.productUnit ?? "-"}</td>
              <td className="border border-black px-2 py-1.5 text-right font-semibold">{it.requestedQty}</td>
              <td className="border border-black px-2 py-1.5 text-center">
                {data.status === "completed" || it.deliveredQty > 0 ? it.deliveredQty : ""}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} className="border border-black px-2 py-1.5 text-right font-bold">
              Total ({data.items.length} {data.items.length === 1 ? "item" : "itens"})
            </td>
            <td className="border border-black px-2 py-1.5 text-right font-bold">{totalQty}</td>
            <td className="border border-black" />
          </tr>
        </tfoot>
      </table>

      <footer className="mt-12 grid grid-cols-3 gap-8 text-center text-xs break-inside-avoid">
        {["Solicitante", "Separador", "Conferente / Recebimento"].map((l) => (
          <div key={l}>
            <div className="border-t border-black pt-1">{l}</div>
            <div className="mt-1 text-[10px]">Data: ____/____/______</div>
          </div>
        ))}
      </footer>
    </article>
  );
}

/* ---------------- Térmica (largura ajustável) ---------------- */
function Termica({ data, totalQty, opts }: { data: Detail; totalQty: number; opts: TermOpts }) {
  // o texto sempre quebra de linha dentro da largura útil (nada fica cortado nas bordas)
  const wrap = { overflowWrap: "anywhere" as const };
  return (
    <article
      className="mx-auto bg-white font-mono leading-snug text-black shadow print:mx-0 print:shadow-none"
      style={{
        width: `${opts.paper}mm`,
        maxWidth: "100%",
        boxSizing: "border-box",
        padding: `2mm ${opts.margin}mm`,
        fontSize: `${FONT_PX[opts.font]}px`,
        ...wrap,
      }}
    >
      <div className="flex flex-col items-center text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-grupo.png" alt="" className="h-12 w-12 object-contain" />
        <div className="mt-1 font-bold" style={{ fontSize: "1.15em" }}>
          GRUPO ANA SOBRAL
        </div>
        <div>REQUISIÇÃO DE REPOSIÇÃO</div>
      </div>

      <div className="my-1 border-t border-dashed border-black" />
      <div className="font-bold" style={{ fontSize: "1.3em" }}>
        Nº {data.id}
      </div>
      <div>{fmtDate(data.createdAt)}</div>
      <div>Unid.: {data.unit ? `${data.unit.code} ${data.unit.name}` : "-"}</div>
      <div>Solic.: {data.createdBy?.name ?? "-"}</div>
      <div>Prior.: {CRIT[data.criticality] ?? data.criticality}</div>
      {data.note ? <div>Obs.: {data.note}</div> : null}

      <div className="my-1 border-t border-dashed border-black" />
      {data.items.map((it, i) => (
        <div key={it.id} className="mb-1 break-inside-avoid">
          <div className="font-bold">
            {i + 1}. {it.productName ?? "-"}
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0">{it.productSku ?? "-"}</span>
            <span className="shrink-0 whitespace-nowrap font-bold">
              {it.requestedQty} {it.productUnit ?? ""}
            </span>
          </div>
          {ITEM_STATUS[it.status] ? (
            <div className="font-bold">
              ** {ITEM_STATUS[it.status]}
              {it.statusNote ? `: ${it.statusNote}` : ""} **
            </div>
          ) : null}
        </div>
      ))}

      <div className="my-1 border-t border-dashed border-black" />
      <div className="flex justify-between gap-2 font-bold">
        <span>
          {data.items.length} {data.items.length === 1 ? "item" : "itens"}
        </span>
        <span>Total: {totalQty}</span>
      </div>

      <div className="mt-6 border-t border-black pt-0.5 text-center">Separador</div>
      <div className="mt-6 border-t border-black pt-0.5 text-center">Recebimento</div>
      <div className="mt-3 text-center" style={{ fontSize: "0.85em" }}>
        — fim —
      </div>
    </article>
  );
}

/* ---------------- Teste de régua ---------------- */
// Régua em milímetros ao longo de TODA a largura configurada (sem margem), com barras nas duas pontas.
// Serve para ver o que a impressora realmente imprime: o primeiro e o último número inteiros mostram a largura útil.
function Regua({ opts }: { opts: TermOpts }) {
  const marks = Array.from({ length: opts.paper + 1 }, (_, mm) => mm);
  return (
    <article
      className="mx-auto bg-white font-mono text-black shadow print:mx-0 print:shadow-none"
      style={{ width: `${opts.paper}mm`, maxWidth: "100%", boxSizing: "border-box", fontSize: "10px" }}
    >
      <div className="px-1 pt-1 text-center font-bold">TESTE DE RÉGUA — {opts.paper} mm</div>
      <div className="relative" style={{ height: "14mm", marginTop: "2mm" }}>
        {/* barras nas pontas: se uma sumir, a impressora está cortando aquele lado */}
        <div className="absolute left-0 top-0 h-full bg-black" style={{ width: "1.2mm" }} />
        <div className="absolute right-0 top-0 h-full bg-black" style={{ width: "1.2mm" }} />
        {marks.map((mm) => {
          const major = mm % 10 === 0;
          const mid = mm % 5 === 0;
          if (!mid) return null;
          return (
            <div key={mm} className="absolute top-0" style={{ left: `${mm}mm` }}>
              <div className="bg-black" style={{ width: "0.3mm", height: major ? "8mm" : "4mm" }} />
              {major && mm > 0 && mm < opts.paper - 4 ? (
                <div className="absolute" style={{ top: "8.5mm", left: "-1.5mm" }}>
                  {mm / 10}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <div className="px-1 pb-1 pt-1 leading-snug" style={{ overflowWrap: "anywhere" }}>
        Cada número = 1 cm. Veja as duas barras grossas (esquerda e direita) e o primeiro e o último número que saíram
        inteiros. Se uma barra sumiu, aumente a margem ou use uma largura menor.
      </div>
      <div className="mt-2 border-t border-dashed border-black" />
      <div className="text-center" style={{ fontSize: "9px" }}>
        — fim do teste —
      </div>
    </article>
  );
}
