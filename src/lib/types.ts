import type { components } from "@/lib/api-types";

type Schemas = components["schemas"];

export type PeriodType = Schemas["PeriodType"];
export type AttachmentStatus = Schemas["AttachmentStatus"];
export type Region = Schemas["Region"];

export type Attachment = Schemas["AttachmentResponse"];
export type Program = Schemas["ProgramResponse"];
export type ProgramPage = Schemas["ProgramPage"];
export type Category = Schemas["CategoryResponse"];
export type CategoryCreate = Schemas["CategoryCreate"];
export type CategoryUpdate = Schemas["CategoryUpdate"];
export type BlacklistEntry = Schemas["BlacklistEntryResponse"];
export type Source = Schemas["SourceResponse"];

/** 백엔드 /me 응답. 백엔드 배포 후 gen:api 로 생성 타입으로 바꾼다 */
export interface Me {
  email: string | null;
  name: string | null;
  digest_enabled: boolean;
  categories: string[];
  regions: Region[];
  keywords: string[];
}

export type PreferencesUpdate = Omit<Me, "email" | "name">;

/** 추천 공고: 공고 필드 + 점수·추천 이유 */
export type RecommendedProgram = Program & { score: number; reasons: string[] };

export interface CrawlStatus {
  running: boolean;
  started_at: string | null;
  finished_at: string | null;
  last_result: {
    collected: number;
    deleted: number;
    retried_attachments: number;
    blocked_by_blacklist: number;
    skipped_closed: number;
    blacklist_expired: number;
    already_running: number;
  } | null;
  database_count: number;
}

/** 검색 순서: latest=최근 등록순(기본), deadline=마감 임박순 */
export type SortOrder = "latest" | "deadline";

export interface ProgramQuery {
  q: string;
  categories: string[];
  regions: string[];
  period_start?: string;
  period_end?: string;
  period_types: PeriodType[];
  favorite?: boolean;
  similar: boolean;
  sort: SortOrder;
  page: number;
  size: number;
}
