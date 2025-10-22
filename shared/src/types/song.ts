import { ObjectId } from 'mongodb';

export interface Stem {
     id: string;
     name: string;
     fileId: ObjectId;
     gain: number;
     az: number;      // Azimuth: 0-360° (0=front, 90=left, 180=back, 270=right)
     el: number;      // Elevation: -90 to 90° (0=ear level, 90=overhead, -90=below)
     r: number;       // Radius: distance in meters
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