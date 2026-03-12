import { SvelteKitAuth } from "@auth/sveltekit"
import Google from "@auth/core/providers/google"
import Credentials from "@auth/core/providers/credentials"
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  AUTH_SECRET,
  MONGODB_URI
} from "$env/static/private"
import bcrypt from "bcryptjs"
import { MongoClient } from "mongodb"

const client = new MongoClient(MONGODB_URI);

async function getDb() {
  await client.connect();
  return client.db('audioxr');
}

export const { handle } = SvelteKitAuth({
  providers: [
    Google({
      clientId: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
    }),
    Credentials({
      name: 'Email and Password',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }

        const db = await getDb();
        const user = await db.collection('users').findOne({
          email: credentials.email
        });

        if (!user) {
          return null;
        }

        const isValid = await bcrypt.compare(
          credentials.password as string,
          user.password
        );

        if (!isValid) {
          return null;
        }

        return {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          phoneNumber: user.phoneNumber
        };
      }
    })
  ],
  secret: AUTH_SECRET,
  trustHost: true,
  callbacks: {
    async signIn({ user, account }) {
      const db = await getDb();

      // For OAuth providers (Google), create or update user
      if (account?.provider === 'google') {
        const existingUser = await db.collection('users').findOne({
          googleId: account.providerAccountId
        });

        if (!existingUser) {
          const result = await db.collection('users').insertOne({
            email: user.email,
            name: user.name,
            provider: 'google',
            googleId: account.providerAccountId,
            phoneNumber: null,
            createdAt: new Date()
          });

          // Store the new user's MongoDB _id in the user object
          user.id = result.insertedId.toString();
        } else {
          // Store the existing user's MongoDB _id
          user.id = existingUser._id.toString();
        }
      }

      return true;
    },
    async jwt({ token, user, account }) {
      // On sign in, store the MongoDB user ID in the token
      if (user) {
        // For Credentials provider, user.id is already the MongoDB _id
        // For Google, we set it in signIn callback
        token.userId = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      // Get MongoDB user ID from token (no DB lookup needed!)
      if (token?.userId) {
        session.user.id = token.userId as string;
      }
      return session;
    }
  }
})
