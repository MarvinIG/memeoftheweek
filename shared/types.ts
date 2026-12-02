export type Role = 'admin' | 'memelead' | 'member'
export type Kind = 'MOTW' | 'MOTM'
export interface User { id: number; username: string; roles: Role[] }
export interface Meme { id: number; title: string; author: string; week: string; month: string; motmMonth: string; image: string; votes: number; motw: number; motm: number }
export interface Round { id: number; kind: Kind; period: string; status: 'open' | 'closed'; memeIds: number[]; selected: number[]; winners: number[]; counts: Record<number, number> }
export interface Dashboard { user: User; memes: Meme[]; rounds: Round[]; week: string; month: string; collectionWeek: string; canUpload: boolean }
