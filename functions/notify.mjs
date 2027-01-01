// Critical tickets arrive on a queue; send each one as a readable email.
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';

const sns = new SNSClient({});

export const format = (ticket) => ({
  Subject: `Citadel critical ticket #${ticket.id}`.slice(0, 100),
  Message: `${ticket.title}\n\nOpened by ${ticket.author}. Priority: ${ticket.priority}.`,
});

export const handler = async ({ Records }) => {
  const batchItemFailures = [];
  for (const record of Records) {
    try {
      await sns.send(new PublishCommand({ TopicArn: process.env.TOPIC_ARN, ...format(JSON.parse(record.body)) }));
    } catch (error) {
      console.error(error.message);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
