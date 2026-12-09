export const GENRE_LABEL = {
  youtube_thumbnail: "YouTubeサムネイル",
  banner: "バナー",
  lp: "LP",
  site: "HP",
  video: "動画",
  graphic: "グラフィック",
} as const;

// Video and other graphics are listed so the schema and UI stay in step; they are not made yet.
export const GENRES_ENABLED = ["youtube_thumbnail", "banner", "lp", "site"] as const;

export const STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  in_progress: "制作中",
  waiting_human: "判断待ち",
  in_review: "確認中",
  approved: "承認済み",
  delivered: "納品済み",
};
