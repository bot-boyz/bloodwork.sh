import { lazy } from "react"

// The rack (decoration) and the sections below the first screen load as their own chunks (App.tsx gives each a
// Suspense boundary), so the first screen's bundle stays small; Start's SSR renders them into the page.
export const Rack = lazy(() => import("./rack/Rack").then((module) => ({ default: module.Rack })))

export const Results = lazy(() => import("./sections/Results").then((module) => ({ default: module.Results })))

export const HowItWorks = lazy(() => import("./sections/HowItWorks").then((module) => ({ default: module.HowItWorks })))

export const Pay = lazy(() => import("./sections/Pay").then((module) => ({ default: module.Pay })))

export const Faq = lazy(() => import("./sections/Faq").then((module) => ({ default: module.Faq })))

export const Cta = lazy(() => import("./sections/Cta").then((module) => ({ default: module.Cta })))
