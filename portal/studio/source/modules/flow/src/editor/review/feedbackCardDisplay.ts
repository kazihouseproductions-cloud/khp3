export type FeedbackCardDisplay = {
  date: boolean;
  timecode: boolean;
  sender: boolean;
  recipient: boolean;
  image: boolean;
  previous: boolean;
};
export const defaultFeedbackCardDisplay: FeedbackCardDisplay = {
  date: true,
  timecode: false,
  sender: true,
  recipient: false,
  image: true,
  previous: false,
};
export const feedbackDisplayLabels: Record<keyof FeedbackCardDisplay, string> =
  {
    date: "Message date",
    timecode: "Timecode",
    sender: "Sender",
    recipient: "Assigned to",
    image: "Attached image",
    previous: "Previous version label",
  };
