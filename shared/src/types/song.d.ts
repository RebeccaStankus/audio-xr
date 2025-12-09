import { ObjectId } from 'mongodb';
export interface Stem {
     id: string;
     name: string;
     fileId: string;
     gain: number;
     // Cartesian coordinates
     mx: number;
     my: number;
     mz: number;
     // Spherical coordinates
     az: number;
     el: number;
     r: number;
}
export interface Song {
     _id?: ObjectId;
     title: string;
     artist: string;
     album?: string;
     year?: number;
     stems: Stem[];
     createdAt: Date;
     updatedAt: Date;
}
export interface StemDTO {
     id: string;
     name: string;
     fileId: string;
     gain: number;
     az: number;
     el: number;
     r: number;
}
export interface SongDTO {
     _id: string;
     title: string;
     artist: string;
     album?: string;
     year?: number;
     stems: StemDTO[];
     createdAt: string;
     updatedAt: string;
}
//# sourceMappingURL=song.d.ts.map