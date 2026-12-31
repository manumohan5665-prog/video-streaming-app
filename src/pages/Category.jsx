import { Link, useParams, useSearchParams } from "react-router-dom";
import CatalogResults from "../components/CatalogResults";
import useCatalog from "../hooks/useCatalog";
import { readPage } from "../utils/catalog";
import {
    GraduationCap,
    Music,
    Laugh,
    Trophy,
    Plane,
    Folder,
    ArrowLeft,
} from "lucide-react";

const categoryInfo = {
    education: {
        name: "Education",
        icon: GraduationCap,
        description: "Learn something new with tutorials, courses, and educational videos.",
    },

    music: {
        name: "Music",
        icon: Music,
        description: "Discover music, performances, playlists, and relaxing sounds.",
    },

    comedy: {
        name: "Comedy",
        icon: Laugh,
        description: "Enjoy funny moments, stand-up comedy, and entertainment.",
    },

    sports: {
        name: "Sports",
        icon: Trophy,
        description: "Watch highlights, skills, matches, and unforgettable sports moments.",
    },

    travel: {
        name: "Travel",
        icon: Plane,
        description: "Explore beautiful destinations, adventures, and travel experiences.",
    },
};

function Category() {
    const { category } = useParams();

    const categoryKey = category?.toLowerCase();

    const currentCategory = Object.hasOwn(categoryInfo, categoryKey) ? categoryInfo[categoryKey] : null;
    const [params] = useSearchParams();
    const result = useCatalog("list", currentCategory ? {
        category: currentCategory.name, page: readPage(params),
    } : null);

    if (!currentCategory) {
        return (
            <main className="page-content">
                <div className="empty-state">
                    <div className="empty-icon"><Folder size={20} strokeWidth={2} /></div>

                    <h3>Category not found</h3>

                    <p>
                        We couldn't find the category you're looking for.
                    </p>

                    <Link
                        to="/explore"
                        className="empty-state-button"
                    >
                        Explore Videos
                    </Link>
                </div>
            </main>
        );
    }

    return (
        <main className="page-content">

            {/* Category Header */}

            <section className="category-page-hero">

                <div className="category-page-icon">
                    <currentCategory.icon size={34} strokeWidth={1.8} />
                </div>

                <div>
                    <span className="section-label">
                        CATEGORY
                    </span>

                    <h1>
                        {currentCategory.name}
                    </h1>

                    <p>
                        {currentCategory.description}
                    </p>

                    <Link to="/explore" className="category-back-button">
                        <ArrowLeft size={16} />
                        <span>Explore all videos</span>
                    </Link>
                </div>

            </section>


            {/* Videos */}

            <section className="category-page-section">

                <div className="category-page-header">

                    <div>
                        <span className="section-label">
                            {currentCategory.name.toUpperCase()}
                        </span>

                        <h2>
                            Videos
                        </h2>
                    </div>

                    <span className="category-video-count">
                        {result.data && result.data.pagination.totalVideos + " videos"}
                    </span>

                </div>


                <CatalogResults result={result} label="category videos" />
            </section>

        </main>
    );
}

export default Category;
