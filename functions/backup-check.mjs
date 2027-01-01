// Alerts when the database has no recent automated backup. A backup that is never checked is a guess.
import { DescribeDBSnapshotsCommand, RDSClient } from '@aws-sdk/client-rds';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';

export const MAX_AGE_HOURS = 26;

export function assess(snapshots, now = Date.now()) {
  const newest = Math.max(0, ...snapshots.filter((s) => s.Status === 'available').map((s) => new Date(s.SnapshotCreateTime).getTime()));
  const ageHours = newest ? (now - newest) / 3_600_000 : Infinity;
  return { ok: ageHours <= MAX_AGE_HOURS, ageHours: Number.isFinite(ageHours) ? Math.round(ageHours) : null };
}

export const handler = async () => {
  const { DBSnapshots } = await new RDSClient({}).send(new DescribeDBSnapshotsCommand({ DBInstanceIdentifier: process.env.DB_ID, SnapshotType: 'automated' }));
  const result = assess(DBSnapshots);
  if (!result.ok) {
    await new SNSClient({}).send(new PublishCommand({ TopicArn: process.env.TOPIC_ARN, Subject: 'Citadel: database backup missing', Message: `Newest automated backup: ${result.ageHours ?? 'none'} hours old.` }));
  }
  return result;
};
