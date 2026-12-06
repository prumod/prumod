import { createServerFn as makeServerFn } from "@tanstack/react-start";

export const bad = makeServerFn({ method: "GET" }).handler(() => {});
