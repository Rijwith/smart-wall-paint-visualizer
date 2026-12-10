import {Finish, Region, Style} from './paint';
export interface Shade {id?: string; name: string; hex: string; brand: string; finish: Finish; category: string}
export interface Pattern {id?: string; name: string; style: Exclude<Style,'solid'|'dual'>; scale: number; description: string}
export interface Settings {maxUploadMB: number; previewNotice: string}
export interface User {id: string; name: string; email: string; role: 'user'|'admin'; favorites?: string[]}
export interface Project {_id: string; name: string; photoId: string; updatedAt: string; regions: Region[]; owner?: string}
export interface Dashboard {
 uploads: number; saved: number; sessionSeconds: number; satisfaction: number|null; ratings: number;
 users: (Omit<User,'id'> & {_id: string; disabled?: boolean; createdAt: string; lastSeenAt?: string})[];
 projects: Project[];
}
