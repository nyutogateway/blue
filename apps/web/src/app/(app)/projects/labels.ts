export const GENRE_LABEL = {
  youtube_thumbnail: "YouTubeサムネイル",
  banner: "バナー",
  lp: "LP・HP",
  video: "動画",
  graphic: "グラフィック",
} as const;

// MVP accepts thumbnails only; the rest are listed so the schema and UI stay in step.
export const GENRES_ENABLED = ["youtube_thumbnail", "lp"] as const;

export const STATUS_LABEL: Record<string, string> = {
  draft: "下書き",
  in_progress: "制作中",
  waiting_human: "判断待ち",
  in_review: "確認中",
  approved: "承認済み",
  delivered: "納品済み",
};
