"use client";

import { useEffect } from "react";

export function BootErrors() {
  useEffect(() => {
    console.error("Harbor API: GET /v1/tax-rates failed with 500");
    void fetch("/sandbox/missing-data.json");
  }, []);
  return null;
}
