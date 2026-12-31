// 根据导航图标名称渲染对应的 SVG 图标。
const icons = {
    plan: (
        <>
            <rect x="4" y="4" width="16" height="17" rx="3" />
            <path d="M8 3v3M16 3v3M4 9h16" />
            <path d="M8.5 13.5h3M8.5 17h6" />
        </>
    ),
    today: (
        <>
            <circle cx="12" cy="12" r="8.4" />
            <circle cx="12" cy="12" r="2.9" fill="currentColor" stroke="none" />
        </>
    ),
    messages: (
        <>
            <rect x="3.2" y="5.2" width="17.6" height="13.6" rx="2.6" />
            <path d="M3.7 7.1l8.3 5.8 8.3-5.8" />
        </>
    ),
    forum: (
        <>
            <path d="M20.4 12.3a7.6 7.6 0 0 1-11 6.8L4.4 20.6l1.5-4.4a7.6 7.6 0 1 1 14.5-3.9z" />
        </>
    ),
    todos: (
        <>
            <rect x="3.4" y="3.4" width="17.2" height="17.2" rx="3.2" />
            <path d="M7.9 12.2l2.8 2.8 5.4-5.9" />
        </>
    ),
    learning: (
        <>
            <path d="M4 7h16M4 12h11.5M4 17h7.5" />
        </>
    ),
    level: (
        <>
            <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z" />
        </>
    ),
    achievements: (
        <>
            <circle cx="12" cy="9.2" r="5.1" />
            <path d="M8.7 13.5L7.1 20.8l4.9-2.5 4.9 2.5-1.6-7.3" />
        </>
    ),
    history: (
        <>
            <path d="M3.9 12a8.1 8.1 0 1 0 2.5-5.8" />
            <path d="M3.4 4.6v4.3h4.3" />
            <path d="M12 8.1v4.3l3 1.8" />
        </>
    ),
    dialog: (
        <>
            <path d="M12 5.2v13.6M5.2 12h13.6" />
        </>
    ),
    settings: (
        <>
            <circle cx="12" cy="12" r="3.1" />
            <path d="M12 2.9v2.5M12 18.6v2.5M4.6 8l2.2 1.2M17.2 14.8l2.2 1.2M4.6 16l2.2-1.2M17.2 9.2l2.2-1.2" />
        </>
    ),
    students: (
        <>
            <circle cx="9.1" cy="8.4" r="3.3" />
            <path d="M2.9 19.8c.6-3.3 3.1-5.5 6.2-5.5s5.6 2.2 6.2 5.5" />
            <path d="M16.1 5.5a3.3 3.3 0 0 1 0 5.8" />
            <path d="M17.5 14.4c2 .5 3.4 2.3 3.7 5.4" />
        </>
    ),
    homework: (
        <>
            <path d="M12 15.4V4.3M7.7 8.6L12 4.3l4.3 4.3" />
            <path d="M4.3 14.9v3.5a1.8 1.8 0 0 0 1.8 1.8h11.8a1.8 1.8 0 0 0 1.8-1.8v-3.5" />
        </>
    ),
    taLevel: (
        <>
            <path d="M12 3.3l7 3.1v5.3c0 4.2-2.9 7.6-7 8.9-4.1-1.3-7-4.7-7-8.9V6.4z" />
            <path d="M9.3 12l2 2 3.5-3.8" />
        </>
    ),
    publish: (
        <>
            <rect x="3.5" y="5.1" width="17" height="15.2" rx="2.6" />
            <path d="M3.5 9.7h17M8.2 3.4v3.4M15.8 3.4v3.4" />
        </>
    ),
    attention: (
        <>
            <path d="M12 3.4l8.3 15.2a1.3 1.3 0 0 1-1.1 2H4.8a1.3 1.3 0 0 1-1.1-2z" />
            <path d="M12 9.4v4.3" />
            <circle cx="12" cy="16.8" r=".95" fill="currentColor" stroke="none" />
        </>
    ),
    check: (
        <>
            <path d="M20.5 6.4l-11 11.2-5.5-5.6" />
        </>
    ),
};

/** 沿用原型侧栏的线形图标，名称由相邻的菜单文字提供。 */
export default function NavIcon({ name }: { name: keyof typeof icons }) {
    return (
        <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            {icons[name]}
        </svg>
    );
}
