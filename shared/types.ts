export type Role = 'admin' | 'memelead' | 'member'
export type Kind = 'MOTW' | 'MOTM' | 'FREE'
export interface User { id: number; username: string; roles: Role[] }
export interface Collection { id: number; title: string; kind: 'weekly' | 'free'; week: string | null; status: 'collecting' | 'voting' | 'closed'; canUpload: boolean }
export interface Meme { id: number; collectionId: number; collectionTitle: string; ranked: boolean; title: string; author: string | null; isOwn: boolean; week: string | null; month: string | null; motmMonth: string | null; image: string; votes: number; motw: number; motm: number }
export interface Round { id: number; collectionId: number | null; kind: Kind; period: string; status: 'open' | 'closed'; memeIds: number[]; selected: number[]; winners: number[]; counts: Record<number, number>; authors: Record<number, string> }
export interface Dashboard { user: User; memes: Meme[]; collections: Collection[]; rounds: Round[]; week: string; month: string; collectionWeek: string; canUpload: boolean }
