"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Download } from "lucide-react";

import { Dialog } from "@/components/ui/dialog";

type Estado = "falta" | "incompleto" | "fuera_rango" | "completo";

type Nuevo = {
  documento: string;
  nombre: string;
  estado: Estado;
  fecha_envio: string | null;
  revisiones?: Record<string, boolean>;
  en_maestra?: boolean | null;
  nota?: string;
};

type Inesperado = Nuevo & { motivo: "maestra" | "ninguna" | "sin_dato" };

type DefRevision = { clave: string; etiqueta: string; corta: string };

type Revision = { etiqueta: string; hecha: boolean; campos: Campo[] };

type FiltroRevision = "todas" | "ninguna" | "tres" | "faltan";

type Respuesta = {
  estudiantes?: Nuevo[];
  sinDocumento?: number;
  repetidos?: number;
  filtroFechaAplicado?: boolean;
  revisiones?: DefRevision[];
  inesperados?: Inesperado[];
  maestraDisponible?: boolean;
  error?: string;
};

type Campo = { etiqueta: string; valor: string };

const ESTADOS: Record<Estado, { etiqueta: string; pill: string }> = {
  falta: { etiqueta: "No ha llenado", pill: "bg-red-50 text-red-800 ring-red-200" },
  incompleto: { etiqueta: "Incompleto", pill: "bg-amber-50 text-amber-800 ring-amber-200" },
  fuera_rango: { etiqueta: "Llenó fuera del rango", pill: "bg-sky-50 text-sky-800 ring-sky-200" },
  completo: { etiqueta: "Completo en el rango", pill: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
};

const ORDEN: Estado[] = ["falta", "incompleto", "fuera_rango", "completo"];

const foco =
  "outline-none focus-visible:ring-2 focus-visible:ring-[#466b3f]/40 focus-visible:ring-offset-1";

const campoFecha =
  "h-10 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-800 hover:border-gray-400 focus:border-[#466b3f] outline-none";

function hoyColombia() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bogota" }).format(new Date());
}

function descargarCSV(lista: Nuevo[], defs: DefRevision[], prefijo = "nuevos_estudiantes") {
  // El apóstrofo evita que Excel interprete texto como fórmula
  const esc = (v: string) =>
    `"${v.replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const filas = [
    ["Documento", "Nombre", "Estado", "Fecha de envío", "En base maestra", ...defs.map((d) => d.etiqueta)],
    ...lista.map((e) => [
      e.documento,
      e.nombre,
      ESTADOS[e.estado].etiqueta,
      e.fecha_envio || "",
      e.en_maestra === null || e.en_maestra === undefined ? "" : e.en_maestra ? "Sí" : "No",
      ...defs.map((d) => (e.revisiones?.[d.clave] ? "Sí" : "No")),
    ]),
  ].map((f) => f.map(esc).join(";"));

  // \uFEFF (BOM) para que Excel lea bien las tildes
  const blob = new Blob(["\uFEFF" + filas.join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${prefijo}_${hoyColombia()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function pedir<T>(parametros: Record<string, string>): Promise<T> {
  const token = localStorage.getItem("unal_token") || "";
  const query = new URLSearchParams(parametros).toString();
  const res = await fetch(`/.netlify/functions/nuevos_estudiantes?${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "No fue posible consultar.");
  return data as T;
}

export default function SeccionNuevosInternos({
  actualizacion,
}: {
  actualizacion?: number;
}) {
  const hoy = hoyColombia();
  const [borrador, setBorrador] = useState({ desde: hoy.slice(0, 8) + "01", hasta: hoy });
  const [rango, setRango] = useState(borrador);

  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  // Lista vacía = todos
  const [vista, setVista] = useState<Estado[]>(["falta"]);
  const [intento, setIntento] = useState(0);

  const [abierto, setAbierto] = useState<Nuevo | null>(null);
  const [campos, setCampos] = useState<Campo[]>([]);
  const [revisionesDetalle, setRevisionesDetalle] = useState<Revision[]>([]);
  const [filtroRev, setFiltroRev] = useState<FiltroRevision>("todas");
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [errorDetalle, setErrorDetalle] = useState("");

  const alternarEstado = (estado: Estado) =>
    setVista((actual) =>
      actual.includes(estado)
        ? actual.filter((x) => x !== estado)
        : [...actual, estado]
    );

  useEffect(() => {
    let vigente = true;

    async function cargar() {
      setCargando(true);
      setError("");
      try {
        const data = await pedir<Respuesta>({ desde: rango.desde, hasta: rango.hasta });
        if (vigente) setDatos(data);
      } catch (err) {
        if (vigente) {
          setDatos(null);
          setError(err instanceof Error ? err.message : "Error al consultar.");
        }
      } finally {
        if (vigente) setCargando(false);
      }
    }

    cargar();
    return () => {
      vigente = false;
    };
  }, [actualizacion, intento, rango]);

  async function verDetalle(e: Nuevo) {
    setAbierto(e);
    setCampos([]);
    setRevisionesDetalle([]);
    setErrorDetalle("");
    setCargandoDetalle(true);
    try {
      const data = await pedir<{ campos: Campo[]; revisiones?: Revision[] }>({
        documento: e.documento,
        desde: rango.desde,
        hasta: rango.hasta,
      });
      setCampos(data.campos);
      setRevisionesDetalle(data.revisiones ?? []);
    } catch (err) {
      setErrorDetalle(err instanceof Error ? err.message : "Error al consultar.");
    } finally {
      setCargandoDetalle(false);
    }
  }

  const rangoValido = borrador.desde !== "" && borrador.hasta !== "" && borrador.desde <= borrador.hasta;

  const lista = datos?.estudiantes ?? [];
  const contar = (e: Estado) => lista.filter((x) => x.estado === e).length;
  const completos = contar("completo");
  const porCompletar = lista.length - completos;
  const avance = lista.length ? Math.floor((completos / lista.length) * 100) : 0;
  // Revisiones: se cuentan sobre los que entregaron dentro del rango
  const defs = datos?.revisiones ?? [];
  const inesperados = datos?.inesperados ?? [];
  const sinMaestra = lista.filter((e) => e.en_maestra === false).length;
  const yaEnMaestra = lista.filter((e) => e.en_maestra === true).length;
  const grupos: { motivo: Inesperado["motivo"]; titulo: string }[] = [
    { motivo: "maestra", titulo: "Ya estaban registrados en la base maestra" },
    { motivo: "ninguna", titulo: "No están en la base maestra ni en la lista de nuevos" },
    { motivo: "sin_dato", titulo: "Fuera de la lista de nuevos (no se pudo consultar la base maestra)" },
  ];
  const numeradas = defs.filter((d) => d.clave !== "sergio");
  const entregaron = lista.filter((e) => e.estado === "completo");
  const hizo = (e: Nuevo, clave: string) => !!e.revisiones?.[clave];
  const conteoRev = (clave: string) => entregaron.filter((e) => hizo(e, clave)).length;
  const conTres = entregaron.filter(
    (e) => numeradas.length > 0 && numeradas.every((d) => hizo(e, d.clave))
  ).length;
  const sinRevision = entregaron.filter((e) => defs.every((d) => !hizo(e, d.clave))).length;

  const pasaRevision = (e: Nuevo) => {
    if (filtroRev === "todas") return true;
    if (filtroRev === "ninguna") return defs.every((d) => !hizo(e, d.clave));
    const todas = numeradas.length > 0 && numeradas.every((d) => hizo(e, d.clave));
    return filtroRev === "tres" ? todas : !todas;
  };

  const porNombre = (a: Nuevo, b: Nuevo) => a.nombre.localeCompare(b.nombre, "es");

  const visibles = lista
    .filter((e) => vista.length === 0 || vista.includes(e.estado))
    .filter(pasaRevision)
    .sort(porNombre);

  // No depende de los filtros de pantalla
  const faltantes = lista.filter((e) => e.estado !== "completo").sort(porNombre);

  return (
    <section
      aria-labelledby="titulo-nuevos"
      className="space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="titulo-nuevos" className="text-lg font-bold text-gray-900">
            Nuevos estudiantes
          </h3>
          <p className="mt-1 text-sm text-gray-600">
            Quiénes enviaron el formulario de recolección de datos en el rango elegido.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => descargarCSV(faltantes, defs, "faltantes")}
            disabled={cargando || faltantes.length === 0}
            className={`inline-flex h-10 items-center gap-2 rounded-lg bg-[#466b3f] px-3.5 text-sm font-medium text-white hover:bg-[#365331] disabled:cursor-not-allowed disabled:opacity-40 ${foco}`}
          >
            <Download className="h-4 w-4" aria-hidden />
            Exportar todos los que faltan ({cargando ? "…" : faltantes.length})
          </button>
          <button
            type="button"
            onClick={() => descargarCSV(visibles, defs)}
            disabled={cargando || visibles.length === 0}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 ${foco}`}
          >
            <Download className="h-4 w-4" aria-hidden />
            Exportar lo que se ve ({cargando ? "…" : visibles.length})
          </button>
        </div>
      </div>

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (rangoValido) setRango(borrador);
        }}
      >
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-gray-600">Desde</span>
          <input
            type="date"
            value={borrador.desde}
            max={borrador.hasta || undefined}
            onChange={(e) => setBorrador((b) => ({ ...b, desde: e.target.value }))}
            className={campoFecha}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-gray-600">Hasta</span>
          <input
            type="date"
            value={borrador.hasta}
            min={borrador.desde || undefined}
            onChange={(e) => setBorrador((b) => ({ ...b, hasta: e.target.value }))}
            className={campoFecha}
          />
        </label>
        <button
          type="submit"
          disabled={!rangoValido || cargando}
          className={`h-10 rounded-lg bg-[#466b3f] px-4 text-sm font-medium text-white hover:bg-[#365331] disabled:cursor-not-allowed disabled:opacity-40 ${foco}`}
        >
          Consultar
        </button>
      </form>

      {cargando ? (
        <p className="py-6 text-center text-sm text-gray-500">Comparando lista...</p>
      ) : error ? (
        <div role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => setIntento((n) => n + 1)}
            className={`mt-2 rounded font-semibold underline ${foco}`}
          >
            Reintentar
          </button>
        </div>
      ) : (
        <>
          {datos?.filtroFechaAplicado === false && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
              REDCap no entregó la fecha de envío, así que el rango no se aplicó:
              se cuentan todos los que han completado el formulario.
            </p>
          )}

          <p className="text-sm text-gray-700">
            <span className="text-3xl font-bold tabular-nums text-gray-900">
              {porCompletar}
            </span>{" "}
            de {lista.length} faltan por completar en este rango
          </p>

          <div
            role="progressbar"
            aria-label="Formularios completos en el rango"
            aria-valuenow={avance}
            aria-valuemin={0}
            aria-valuemax={100}
            className="h-3 overflow-hidden rounded-full bg-gray-100"
          >
            <div className="h-full bg-emerald-600" style={{ width: `${avance}%` }} />
          </div>

          {defs.length > 0 && (
            <div className="rounded-lg border border-gray-200 p-4">
              <p className="text-sm font-semibold text-gray-900">
                Revisiones de los que entregaron en el rango ({entregaron.length})
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                {defs.map((d) => (
                  <div key={d.clave}>
                    <dt className="text-xs text-gray-500">{d.etiqueta}</dt>
                    <dd className="mt-0.5 text-xl font-semibold tabular-nums text-gray-900">
                      {conteoRev(d.clave)}
                      <span className="text-xs font-normal text-gray-500"> de {entregaron.length}</span>
                    </dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-gray-500">
                    Con {numeradas.map((d) => d.corta.replace("R", "")).join(", ")} completas
                  </dt>
                  <dd className="mt-0.5 text-xl font-semibold tabular-nums text-emerald-700">
                    {conTres}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-500">Sin ninguna revisión</dt>
                  <dd className="mt-0.5 text-xl font-semibold tabular-nums text-red-700">
                    {sinRevision}
                  </dd>
                </div>
              </dl>

              <label className="mt-4 block">
                <span className="mb-1.5 block text-xs font-medium text-gray-600">
                  Filtrar la lista por revisiones
                </span>
                <select
                  value={filtroRev}
                  onChange={(e) => setFiltroRev(e.target.value as FiltroRevision)}
                  className={campoFecha}
                >
                  <option value="todas">Todas</option>
                  <option value="tres">Con las {numeradas.length} revisiones numeradas</option>
                  <option value="faltan">Falta alguna de las numeradas</option>
                  <option value="ninguna">Sin ninguna revisión</option>
                </select>
              </label>
            </div>
          )}

          <div
            role="group"
            aria-label="Filtrar por estado (puedes elegir varios)"
            className="flex flex-wrap gap-2"
          >
            {[...ORDEN, null].map((estado) => {
              const activo = estado ? vista.includes(estado) : vista.length === 0;
              return (
                <button
                  key={estado ?? "todos"}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => (estado ? alternarEstado(estado) : setVista([]))}
                  className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${foco} ${
                    activo
                      ? "border-[#466b3f] bg-[#466b3f] text-white"
                      : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {estado ? ESTADOS[estado].etiqueta : "Todos"} (
                  {estado ? contar(estado) : lista.length})
                </button>
              );
            })}
          </div>

          {visibles.length === 0 ? (
            <p className="rounded-lg bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">
              No hay estudiantes en esta vista.
            </p>
          ) : (
            <ul className="max-h-[360px] divide-y divide-gray-100 overflow-auto rounded-lg border border-gray-200">
              {visibles.map((e) => {
                const contenido = (
                  <>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-gray-900">
                        {e.nombre || "Sin nombre"}
                      </span>
                      <span className="block text-xs text-gray-500">
                        Documento {e.documento}
                        {e.fecha_envio ? ` · Envió el ${e.fecha_envio}` : ""}
                      </span>
                      {e.en_maestra !== null && e.en_maestra !== undefined && (
                        <span
                          className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${
                            e.en_maestra
                              ? "bg-violet-50 text-violet-800 ring-violet-200"
                              : "bg-gray-50 text-gray-600 ring-gray-200"
                          }`}
                        >
                          {e.en_maestra ? "Ya en la base maestra" : "No registrado en la maestra"}
                        </span>
                      )}
                      {e.estado !== "falta" && defs.length > 0 && (
                        <span className="mt-1 flex flex-wrap gap-1">
                          {defs.map((d) => (
                            <span
                              key={d.clave}
                              title={`${d.etiqueta}: ${hizo(e, d.clave) ? "hecha" : "pendiente"}`}
                              className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                                hizo(e, d.clave)
                                  ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                                  : "bg-gray-50 text-gray-400 ring-gray-200"
                              }`}
                            >
                              {d.corta}
                            </span>
                          ))}
                        </span>
                      )}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${ESTADOS[e.estado].pill}`}
                    >
                      {ESTADOS[e.estado].etiqueta}
                    </span>
                  </>
                );

                return (
                  <li key={e.documento}>
                    {e.estado === "falta" ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                        {contenido}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => verDetalle(e)}
                        className={`flex w-full flex-wrap items-center justify-between gap-2 px-4 py-3 text-left hover:bg-[#f6f9f5] ${foco}`}
                      >
                        {contenido}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {datos?.maestraDisponible === false && (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              No se pudo consultar la base maestra. Las alertas de abajo no pueden
              distinguir si ya estaban registrados.
            </p>
          )}

          {datos?.maestraDisponible !== false && (
            <p className="text-xs text-gray-600">
              Base maestra: {sinMaestra} de {lista.length} de la lista aún no están
              registrados (es lo normal en nuevos)
              {yaEnMaestra > 0
                ? `. ${yaEnMaestra} de la lista ya están en la maestra: conviene revisarlos`
                : ""}
              .
            </p>
          )}

          {inesperados.length > 0 && (
            <div
              role="region"
              aria-label="Enviaron papeles sin estar en la lista"
              className="rounded-lg border border-amber-200 bg-amber-50 p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <AlertTriangle className="h-4 w-4 flex-none" aria-hidden />
                Enviaron papeles sin estar en la lista de nuevos ({inesperados.length})
              </p>
              <p className="mt-1 text-xs text-amber-900/80">
                Hay que revisar por qué enviaron.
              </p>

              {grupos.map((g) => {
                const items = inesperados.filter((i) => i.motivo === g.motivo);
                if (items.length === 0) return null;

                return (
                  <div key={g.motivo} className="mt-3">
                    <p className="text-xs font-semibold text-amber-900">
                      {g.titulo} ({items.length})
                    </p>
                    <ul className="mt-1.5 max-h-[220px] divide-y divide-amber-100 overflow-auto rounded-lg border border-amber-200 bg-white">
                      {items.map((i) => (
                        <li key={i.documento}>
                          <button
                            type="button"
                            onClick={() => verDetalle({ ...i, nota: g.titulo })}
                            className={`flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left hover:bg-amber-50 ${foco}`}
                          >
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-semibold text-gray-900">
                                {i.nombre || "Sin nombre"}
                              </span>
                              <span className="block text-xs text-gray-500">
                                Documento {i.documento}
                                {i.fecha_envio ? ` · Envió el ${i.fecha_envio}` : ""}
                              </span>
                            </span>
                            <span className="text-xs font-medium text-[#466b3f]">Ver lo que envió</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-xs text-gray-500">
            Haz clic en un estudiante para ver lo que diligenció. Los datos
            sensibles aparecen solo como «Registrado».
          </p>

          {((datos?.sinDocumento ?? 0) > 0 || (datos?.repetidos ?? 0) > 0) && (
            <p className="text-xs text-amber-800">
              Revisa la lista. Filas sin documento: {datos?.sinDocumento}. Documentos
              repetidos: {datos?.repetidos}. No se cuentan en el total.
            </p>
          )}
        </>
      )}

      {abierto && (
        <Dialog
          open={!!abierto}
          onClose={() => setAbierto(null)}
          size="lg"
          title={`Formulario - ${abierto.nombre || abierto.documento}`}
          description={`Documento ${abierto.documento} · ${abierto.nota ?? ESTADOS[abierto.estado].etiqueta}`}
        >
          {cargandoDetalle ? (
            <p className="py-8 text-center text-sm text-gray-500">Cargando...</p>
          ) : errorDetalle ? (
            <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
              {errorDetalle}
            </p>
          ) : (
            <dl className="divide-y divide-gray-100 rounded-lg border border-gray-200">
              {campos.map((c) => (
                <div
                  key={c.etiqueta}
                  className="grid gap-1 px-4 py-2.5 sm:grid-cols-[200px_1fr]"
                >
                  <dt className="text-xs font-medium text-gray-500">{c.etiqueta}</dt>
                  <dd
                    className={`break-words text-sm ${
                      c.valor === "Sin diligenciar"
                        ? "font-semibold text-red-700"
                        : "text-gray-900"
                    }`}
                  >
                    {c.valor}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {!cargandoDetalle && !errorDetalle && revisionesDetalle.length > 0 && (
            <div className="mt-5 space-y-3">
              <h4 className="text-sm font-semibold text-gray-900">Revisiones</h4>
              {revisionesDetalle.map((r) => (
                <div key={r.etiqueta} className="rounded-lg border border-gray-200">
                  <div className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-sm font-medium text-gray-900">{r.etiqueta}</span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${
                        r.hecha
                          ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                          : "bg-gray-50 text-gray-500 ring-gray-200"
                      }`}
                    >
                      {r.hecha ? "Hecha" : "Pendiente"}
                    </span>
                  </div>
                  {r.hecha && (
                    <dl className="divide-y divide-gray-100 border-t border-gray-100">
                      {r.campos.map((c) => (
                        <div key={c.etiqueta} className="grid gap-1 px-4 py-2 sm:grid-cols-[200px_1fr]">
                          <dt className="text-xs font-medium text-gray-500">{c.etiqueta}</dt>
                          <dd className="break-words text-sm text-gray-900">{c.valor}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => setAbierto(null)}
              className={`inline-flex h-10 items-center rounded-lg border border-gray-300 bg-white px-3.5 text-sm font-medium text-gray-700 hover:bg-gray-50 ${foco}`}
            >
              Cerrar
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}