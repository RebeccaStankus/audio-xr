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

// API response types (with serialized IDs/dates)
export interface StemDTO {
     id: string;
     name: string;
     fileId: string;  // Serialized ObjectId
     gain: number;
     az: number;
     el: number;
     r: number;
}

export interface SongDTO {
     _id: string;     // Serialized ObjectId
     title: string;
     artist: string;
     album?: string;
     year?: number;
     stems: StemDTO[];
     createdAt: string;  // Serialized Date
     updatedAt: string;
}