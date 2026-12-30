// Bucket privé `medias`, par l'API S3 de Neon.
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface Envoi {
  url: string;
  methode: 'PUT';
  entetes: Record<string, string>;
}
export interface Lecture {
  corps: ReadableStream<Uint8Array>;
  taille: number;
  plage?: string;
}
export interface Stockage {
  /** Adresse d'envoi : le stockage refuse tout autre contenu, taille ou type que ceux signés. */
  signer(o: { cle: string; mime: string; taille: number; sha1: string }): Promise<Envoi>;
  /** Écriture serveur, réservée aux petits fichiers déjà contrôlés (avatar). */
  ecrire(cle: string, corps: Uint8Array, mime: string): Promise<void>;
  taille(cle: string): Promise<number | null>;
  debut(cle: string, octets: number): Promise<Uint8Array>;
  lire(cle: string, plage?: string): Promise<Lecture>;
  supprimer(cles: string[]): Promise<void>;
}

export function ouvrirS3(env: Record<string, string | undefined>): Stockage {
  const Bucket = env.S3_BUCKET || 'medias';
  const client = new S3Client({
    endpoint: env.AWS_ENDPOINT_URL_S3,
    region: env.AWS_REGION,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID ?? '', secretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? '' },
  });
  return {
    async signer({ cle, mime, taille, sha1 }) {
      const somme = Buffer.from(sha1, 'hex').toString('base64');
      const url = await getSignedUrl(
        client,
        new PutObjectCommand({ Bucket, Key: cle, ContentType: mime, ContentLength: taille, ChecksumSHA1: somme }),
        {
          expiresIn: 1800,
          unhoistableHeaders: new Set(['x-amz-checksum-sha1']),
          signableHeaders: new Set(['host', 'content-type', 'content-length', 'x-amz-checksum-sha1']),
        },
      );
      return { url, methode: 'PUT', entetes: { 'Content-Type': mime, 'x-amz-checksum-sha1': somme } };
    },
    async ecrire(cle, corps, mime) {
      await client.send(new PutObjectCommand({ Bucket, Key: cle, Body: corps, ContentType: mime }));
    },
    async taille(cle) {
      try {
        return (await client.send(new HeadObjectCommand({ Bucket, Key: cle }))).ContentLength ?? 0;
      } catch (e: any) {
        if (e?.$metadata?.httpStatusCode === 404) return null;
        throw e;
      }
    },
    async debut(cle, octets) {
      const r = await client.send(new GetObjectCommand({ Bucket, Key: cle, Range: `bytes=0-${octets - 1}` }));
      return r.Body!.transformToByteArray();
    },
    async lire(cle, plage) {
      const r = await client.send(new GetObjectCommand({ Bucket, Key: cle, Range: plage }));
      return {
        corps: r.Body!.transformToWebStream() as ReadableStream<Uint8Array>,
        taille: r.ContentLength ?? 0,
        plage: r.ContentRange,
      };
    },
    async supprimer(cles) {
      for (let i = 0; i < cles.length; i += 1000) {
        const r = await client.send(
          new DeleteObjectsCommand({
            Bucket,
            Delete: { Objects: cles.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
          }),
        );
        if (r.Errors?.length) throw new Error('Stockage : suppression refusée (endpoint).');
      }
    },
  };
}
