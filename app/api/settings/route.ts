import { NextResponse } from "next/server";
import { getSettings, type Settings } from "@/lib/db";

/** 合法的 arXiv 查询串：只允许字母数字、空格、冒号和少量操作符 */
function sanitizeArxivQuery(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, "+")
    .replace(/[^A-Za-z0-9+:._\-]/g, "")
    .slice(0, 300);
}

function sanitizeOpenAlexQuery(input: string): string {
  return input.trim().replace(/[<>]/g, "").replace(/\s+/g, " ").slice(0, 180);
}

export async function GET() {
  try {
    const s = getSettings();
    return NextResponse.json({
      ...s,
      sources: {
        openalex: { enabled: true, note: "主检索：正式论文、venue、引用数与论文 OA；结果保留 Work ID" },
        arxiv: { enabled: true, note: "预印本补充：摘要、comment、代码库链接；不等同正式出版来源" },
        letpub: { enabled: true, note: "仅凭 Crossref 核验的期刊 ISSN 展示 JIF、JCR 分区、SCIE 与期刊 OA；需人工核对" },
        wos: {
          enabled: true,
          note: "仅导入用户在合法机构会话中主动导出的 RIS；DOI 精确匹配优先，标题只允许完全一致，不接管登录或爬取网页。",
        },
        googleScholar: {
          enabled: false,
          note: "无公开 API，无法抓取。仅提供详情页跳转链接。",
        },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as {
      topic?: unknown;
      openAlexQuery?: unknown;
      arxivQuery?: unknown;
      preferCode?: unknown;
    };

    const current = getSettings();

    const topic = typeof body.topic === "string" ? body.topic.trim().slice(0, 60) : current.topic;
    const openAlexQuery =
      typeof body.openAlexQuery === "string"
        ? sanitizeOpenAlexQuery(body.openAlexQuery)
        : current.openAlexQuery;
    const arxivQuery =
      typeof body.arxivQuery === "string" ? sanitizeArxivQuery(body.arxivQuery) : current.arxivQuery;
    const preferCode =
      typeof body.preferCode === "boolean" ? body.preferCode : current.preferCode;

    if (topic.length === 0) {
      return NextResponse.json({ error: "方向名称不能为空" }, { status: 400 });
    }
    if (openAlexQuery.length === 0) {
      return NextResponse.json(
        { error: "OpenAlex 检索词不能为空。" },
        { status: 400 },
      );
    }
    if (arxivQuery.length === 0 || !/[A-Za-z]/.test(arxivQuery)) {
      return NextResponse.json(
        { error: "arXiv 查询串为空或格式不对。示例：all:facade+AND+cat:cs.CV" },
        { status: 400 },
      );
    }

    const { getDb } = await import("@/lib/db");
    getDb()
      .prepare(
        "UPDATE settings SET topic = ?, query = ?, openalex_query = ?, prefer_code = ?, updated_at = datetime('now') WHERE id = 1",
      )
      .run(topic, arxivQuery, openAlexQuery, preferCode ? 1 : 0);

    const next: Settings = { topic, arxivQuery, openAlexQuery, preferCode };
    return NextResponse.json({ ok: true, ...next });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
