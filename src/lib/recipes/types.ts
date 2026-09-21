export type Recipe = {
  id: string;
  title: string;
  note: string;
  host: string;
  script: string;
  author: string;
  mine: boolean;
  createdAt: string;
  updatedAt: string;
};

export type RecipeResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };
