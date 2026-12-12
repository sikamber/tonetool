import type { components } from "./schema";

type Schemas = components["schemas"];

export type Piece = Schemas["Piece"];
export type Measure = Schemas["Measure"];
export type Note = Schemas["Note"];
export type Section = Schemas["Section"];
export type Track = Schemas["Track"];
export type PieceSummary = Schemas["PieceSummary"];
export type TrackSummary = Schemas["TrackSummary"];
export type PieceEdits = Schemas["PieceEdits"];
export type TrackEdit = Schemas["TrackEdit"];
export type MeasureEdit = Schemas["MeasureEdit"];
export type VoiceKind = Track["voice"];
export type SessionStatus = Schemas["SessionStatus"];
export type Key = Schemas["Key"];
export type Mode = Schemas["Mode"];
export type Swing = Schemas["Swing"];
export type AudioSettings = Schemas["AudioSettings"];
export type PieceAudio = Schemas["PieceAudio"];
export type PieceFileResult = Schemas["PieceFileResult"];
