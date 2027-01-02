export interface SuggestedPrompt {
  id: string;
  title: string;
  prompt: string;
  category: string;
}

export const SUGGESTED_PROMPTS: readonly SuggestedPrompt[] = [
  {
    id: 'prompt-what-is-cds',
    title: 'What is a CDS account?',
    prompt: 'What is a CDS account in Sri Lanka and how does it work with the Colombo Stock Exchange?',
    category: 'General',
  },
  {
    id: 'prompt-documents',
    title: 'Required documents',
    prompt: 'What documents are required to open an individual CDS account in Sri Lanka?',
    category: 'Documents',
  },
  {
    id: 'prompt-brokers',
    title: 'Brokers & advisers',
    prompt: 'How do broker companies and investment advisers support my CDS registration?',
    category: 'Advisory',
  },
  {
    id: 'prompt-start',
    title: 'Start CDS registration',
    prompt: 'I want to start a new CDS account registration.',
    category: 'Onboarding',
  },
];
