// Portfolio content. HarvAI's overview is based on the user-supplied pitch deck.
// No implementation stack, repository URL or measured business outcomes were supplied for HarvAI.

export const profile = {
  name: 'Sourav Aggarwal',
  role: 'Full-stack software engineer',
};

export const projects = [
  {
    id: 'query-visualizer',
    title: 'SQL Query Visualizer',
    navTitle: 'Query Visualizer',
    headline: ['Making queries', 'make sense.'],
    eyebrow: 'Making the invisible visible',
    shortDescription:
      'SQL and ORM queries, mapped into execution graphs to reveal expensive operations.',
    story: {
      problem:
        'SQL and ORM queries can hide expensive operations. I wanted a clearer way to understand their execution flow and spot optimization opportunities.',
      approach:
        'I built a React tool that parses SQL and JavaScript/Python ORM queries into AST-based execution graphs, with complexity indicators and formatted query exploration.',
      lesson:
        'Understanding what the database is doing is the starting point for improving a query.',
    },
    tags: ['React', 'SQL', 'Developer tools'],
    demo: 'https://query-visualizer.vercel.app/',
    github: 'https://github.com/100RAV-AGGARWAL/query-visualizer',
    screenshot: '/assets/projects/query-visualizer.png',
  },
  {
    id: 'harvai',
    title: 'HarvAI',
    headline: ['Every version.', 'One trusted record.'],
    eyebrow: 'From first draft to trusted record',
    shortDescription:
      'A document lifecycle platform designed to connect drafting, review, signing and verified records.',
    story: {
      problem:
        'Drafts, review comments and signed copies can become scattered across email and files. Teams have to reconstruct the history to work out which version to trust.',
      approach:
        'HarvAI is designed around one document lifecycle: template-based drafting, maker–reviewer approval, signing, returned-copy verification and publication of a trusted record. AI assists with drafting, comparison and search, while people own approval and publication decisions.',
      lesson:
        'A trusted document needs more than its final file. Its versions, approvals, signatures and verification evidence need to stay connected, with clear ownership at every handoff.',
    },
    tags: ['Document workflows', 'AI assistance', 'Audit trails'],
    demo: 'https://harvai.vercel.app/',
    github: null,
    screenshot: '/assets/projects/harvai-workflow.svg',
    screenshotAlt:
      'HarvAI document lifecycle: create, review, sign, verify and publish a trusted record',
    screenshotCaption: 'Document lifecycle overview, based on the HarvAI pitch deck.',
    workflow: [
      {
        label: 'Create',
        title: 'Start with a controlled draft.',
        description:
          'Choose a template, add metadata and develop the document with AI drafting assistance. The maker owns the content.',
      },
      {
        label: 'Review',
        title: 'Make approval a separate step.',
        description:
          'A reviewer examines changes and comments before approving a specific version. A maker cannot approve their own document.',
      },
      {
        label: 'Sign',
        title: 'Keep signatures tied to a version.',
        description:
          'An authorized signatory signs the approved version. Client submission locks the content; the returned signed copy remains a separate version.',
      },
      {
        label: 'Verify',
        title: 'Check what came back.',
        description:
          'Compare the returned signed copy with the submitted document. A person confirms the result before handing the verified record to the Data Office.',
      },
      {
        label: 'Publish',
        title: 'Keep one trusted final record.',
        description:
          'Validate metadata and version lineage, then publish one active canonical record. Earlier versions and the audit trail remain connected.',
      },
    ],
  },
  {
    id: 'aplavankula',
    title: 'Aplavankula',
    headline: ['Information.', 'With a purpose.'],
    eyebrow: 'Information with a purpose',
    shortDescription: 'An application exploring flood monitoring, prediction, and alerts in India.',
    story: {
      problem:
        'The project explored how flood information could reach both local communities and authorities.',
      approach:
        'Aplavankula combines a Flutter application, a Node.js backend, and web APIs around flood monitoring and prediction.',
      lesson:
        'The project connects monitoring with its intended next step: informing the people affected.',
    },
    tags: ['Flutter', 'Node.js', 'Web APIs'],
    demo: null,
    github: 'https://github.com/100RAV-AGGARWAL/FMA-SIH',
    screenshot: '/assets/projects/aplavankula.png',
  },
];

export const experiences = [
  {
    id: 'zs-associates',
    shortName: 'ZS Associates',
    company: 'ZS Associates',
    role: 'Business Technology Solutions Associate Consultant (Software Engineer)',
    period: 'Jul 2024 - Present',
    summary:
      'Building microservices and document collaboration tools for enterprise teams, including a Fortune 500 pharmaceutical platform. Improved API performance by approximately 90% and reduced concurrent API load by 97% using SSE and streaming responses.',
    lesson:
      'Query optimization, caching and fewer service calls improve API performance. Streaming updates replace polling, while shared API conventions and automated checks keep services maintainable.',
    tags: ['FastAPI', 'React', 'PostgreSQL', 'SQLAlchemy', 'Angular'],
    awards: ['ZS Impact Award', 'Recognize Award'],
  },
  {
    id: 'electrade',
    shortName: 'Electrade',
    company: 'Electrade by Hatchnhack',
    role: 'SDE Intern',
    period: 'Feb 2023 - Jun 2024',
    summary:
      'Built product matching, CRM, and catalog tools for an electronics marketplace. Worked on vendor workflows, order automation, and the React Native mobile application.',
    lesson:
      'Product work extended across customer journeys, internal operations, and API performance.',
    tags: ['Angular', 'TypeScript', 'Node.js', 'React Native', 'Python'],
  },
  {
    id: 'kshipta',
    shortName: 'Kshipta',
    company: 'Kshipta Technologies LLP',
    role: 'SDE Intern',
    period: 'Jun 2021 - Sept 2022',
    summary:
      'Designed and implemented web modules for Pathlaws and Panchshastra, including APIs, payments, authentication, and user management. Built a Flutter app proof of concept with persistent login and push notifications.',
    lesson: 'End-to-end work connected interface design with APIs, data, and authentication.',
    tags: ['Angular', 'Node.js', 'Flutter', 'MongoDB', 'MySQL'],
  },
];

export const contact = {
  email: 'souravagg01@gmail.com',
  github: 'https://github.com/100RAV-AGGARWAL',
  linkedin: 'https://www.linkedin.com/in/sourav-aggarwal/',
  resume: '/assets/resume/sourav-aggarwal-resume-2026-06-23.pdf',
};
